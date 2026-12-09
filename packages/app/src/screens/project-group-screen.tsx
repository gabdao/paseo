import { useCallback, useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import type { ProjectLabel, ProjectTicket, ProjectTicketStatus } from "@getpaseo/protocol/messages";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { MenuHeader } from "@/components/headers/menu-header";
import { Button } from "@/components/ui/button";
import { DensityIcon } from "@/components/ui/density-icon";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { labelColor, TicketBoard as TicketView, TicketList } from "@/components/project-tickets";
import type { TicketGrouping } from "@/projects/ticket-groups";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/contexts/toast-context";
import { useOpenAddProject } from "@/hooks/use-open-add-project";
import { useHostProjects } from "@/projects/host-projects";
import { useStartProjectConversation, useStartTicket } from "@/projects/start-ticket";
import { shortDate } from "@/projects/ticket-dates";
import { useWorkspaceFields } from "@/stores/session-store-hooks";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";
import { router, type Href } from "expo-router";
import {
  useProjectGroup,
  useProjectGroupActions,
  useProjectTicketActions,
  useProjectTickets,
  type ProjectGroupView,
  type ProjectTicketDraft,
} from "@/projects/project-groups";
import { confirmDialog } from "@/utils/confirm-dialog";
import { toErrorMessage } from "@/utils/error-messages";

// The page of one of the user's projects: its tickets in three columns, to do, in progress and
// done, and the repositories it gathers. A ticket opens in a sheet where it is written, moved
// between columns and deleted.

type Tab = "tickets" | "conversations" | "repositories";

const STATUSES: readonly ProjectTicketStatus[] = ["todo", "in_progress", "done"];

/** One project's page, for the route /h/[serverId]/project/[groupId]. */
export function ProjectGroupScreen({
  serverId,
  groupId,
}: {
  serverId: string;
  groupId: string;
}): ReactElement {
  const { t } = useTranslation();
  const group = useProjectGroup(serverId, groupId);
  const [tab, setTab] = useState<Tab>("tickets");
  const tabs = useMemo(
    () => [
      { value: "tickets" as const, label: t("projectPage.tabs.tickets") },
      { value: "conversations" as const, label: t("projectPage.tabs.conversations") },
      { value: "repositories" as const, label: t("projectPage.tabs.repositories") },
    ],
    [t],
  );

  return (
    <View style={styles.container}>
      <MenuHeader title={group?.name ?? t("projectPage.loading")} />
      {group ? (
        <View style={styles.body}>
          <SegmentedControl
            options={tabs}
            value={tab}
            onValueChange={setTab}
            style={styles.tabs}
            testID="project-page-tabs"
          />
          {tab === "tickets" ? <TicketBoard group={group} /> : null}
          {tab === "conversations" ? <ConversationList group={group} /> : null}
          {tab === "repositories" ? <RepositoryList group={group} /> : null}
        </View>
      ) : (
        <View style={styles.center}>
          <LoadingSpinner size="large" color={styles.spinner.color} />
        </View>
      )}
    </View>
  );
}

type Editing = {
  ticket: ProjectTicket | null;
  status: ProjectTicketStatus;
  labels: string[];
} | null;

type TicketLayout = "list" | "board";

function TicketBoard({ group }: { group: ProjectGroupView }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { tickets, loading, error } = useProjectTickets(group.serverId, group.groupId);
  const actions = useProjectTicketActions(group.serverId, group.groupId);
  const [layout, setLayout] = useState<TicketLayout>("list");
  const [grouping, setGrouping] = useState<TicketGrouping>("status");
  const [editing, setEditing] = useState<Editing>(null);
  const close = useCallback(() => setEditing(null), []);
  const [starting, setStarting] = useState<ProjectTicket | null>(null);
  const closeStart = useCallback(() => setStarting(null), []);
  const startTicket = useCallback((ticket: ProjectTicket) => {
    setEditing(null);
    setStarting(ticket);
  }, []);
  const openNew = useCallback(
    (target: { status: ProjectTicketStatus; labels: string[] }) =>
      setEditing({ ticket: null, ...target }),
    [],
  );
  const handleNewTodo = useCallback(() => openNew({ status: "todo", labels: [] }), [openNew]);
  const openTicket = useCallback(
    (ticket: ProjectTicket) =>
      setEditing({ ticket, status: ticket.status, labels: ticket.labels ?? [] }),
    [],
  );
  const move = useCallback(
    (ticket: ProjectTicket, status: ProjectTicketStatus) => {
      if (ticket.status === status) return;
      actions
        .save({
          ticketId: ticket.ticketId,
          title: ticket.title,
          description: ticket.description,
          status,
        })
        .catch((failure) => toast.error(toErrorMessage(failure)));
    },
    [actions, toast],
  );
  const layouts = useMemo(
    () => [
      { value: "list" as const, label: t("projectPage.tickets.list") },
      { value: "board" as const, label: t("projectPage.tickets.board") },
    ],
    [t],
  );
  const groupings = useMemo(
    () => [
      { value: "status" as const, label: t("projectPage.tickets.byStatus") },
      { value: "label" as const, label: t("projectPage.tickets.byLabel") },
    ],
    [t],
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <LoadingSpinner size="large" color={styles.spinner.color} />
      </View>
    );
  }
  const Tickets = layout === "list" ? TicketList : TicketView;
  return (
    <View style={styles.board}>
      <View style={styles.boardBar}>
        {error ? <Text style={styles.error}>{error.message}</Text> : <View />}
        <View style={styles.barActions}>
          <SegmentedControl
            options={groupings}
            value={grouping}
            onValueChange={setGrouping}
            size="sm"
            testID="project-ticket-grouping"
          />
          <SegmentedControl
            options={layouts}
            value={layout}
            onValueChange={setLayout}
            size="sm"
            testID="project-ticket-layout"
          />
          <Button variant="default" size="sm" onPress={handleNewTodo} testID="project-ticket-new">
            {t("projectPage.tickets.new")}
          </Button>
        </View>
      </View>
      <Tickets
        tickets={tickets}
        labels={group.labels}
        grouping={grouping}
        onOpen={openTicket}
        onNew={openNew}
        onMove={move}
      />
      {editing ? (
        <TicketSheet group={group} editing={editing} onClose={close} onStart={startTicket} />
      ) : null}
      {starting ? <StartTicketSheet group={group} ticket={starting} onClose={closeStart} /> : null}
    </View>
  );
}

function TicketSheet({
  group,
  editing,
  onClose,
  onStart,
}: {
  group: ProjectGroupView;
  editing: NonNullable<Editing>;
  onClose: () => void;
  /** Opens the start sheet for a saved ticket that isn't done. */
  onStart: (ticket: ProjectTicket) => void;
}) {
  const { t } = useTranslation();
  const actions = useProjectTicketActions(group.serverId, group.groupId);
  const existing = editing.ticket;
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [status, setStatus] = useState<ProjectTicketStatus>(editing.status);
  const [labels, setLabels] = useState<string[]>(editing.labels);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const statusOptions = useMemo(
    () => STATUSES.map((value) => ({ value, label: t(`projectPage.tickets.status.${value}`) })),
    [t],
  );
  const canSave = title.trim().length > 0 && !saving;

  const handleSave = useCallback(async () => {
    if (!canSave) return;
    setSaving(true);
    const draft: ProjectTicketDraft = { title, description, status, labels };
    if (existing) draft.ticketId = existing.ticketId;
    try {
      await actions.save(draft);
      onClose();
    } catch (failure) {
      setError(toErrorMessage(failure));
      setSaving(false);
    }
  }, [actions, canSave, description, existing, labels, onClose, status, title]);

  const handleDelete = useCallback(async () => {
    if (!existing) return;
    const confirmed = await confirmDialog({
      title: t("projectPage.tickets.deleteTitle", { title: existing.title }),
      message: t("projectPage.tickets.deleteMessage"),
      confirmLabel: t("projectPage.tickets.delete"),
      cancelLabel: t("common.actions.cancel"),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await actions.remove(existing.ticketId);
      onClose();
    } catch (failure) {
      setError(toErrorMessage(failure));
    }
  }, [actions, existing, onClose, t]);

  const header = useMemo<SheetHeader>(
    () => ({
      title: existing ? t("projectPage.tickets.edit") : t("projectPage.tickets.new"),
    }),
    [existing, t],
  );
  const handleStart = useCallback(() => {
    if (existing) onStart(existing);
  }, [existing, onStart]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        {existing ? (
          <Button variant="ghost" onPress={handleDelete} disabled={saving}>
            {t("projectPage.tickets.delete")}
          </Button>
        ) : null}
        <View style={styles.footerSpacer} />
        {existing && existing.status !== "done" ? (
          <Button
            variant="outline"
            onPress={handleStart}
            disabled={saving}
            testID="project-ticket-start"
          >
            {t("projectPage.tickets.start")}
          </Button>
        ) : null}
        <Button variant="secondary" onPress={onClose} disabled={saving}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          variant="default"
          onPress={handleSave}
          disabled={!canSave}
          loading={saving}
          testID="project-ticket-save"
        >
          {t("projectPage.tickets.save")}
        </Button>
      </View>
    ),
    [canSave, existing, handleDelete, handleSave, handleStart, onClose, saving, t],
  );

  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      footer={footer}
      desktopMaxWidth={520}
      testID="project-ticket-sheet"
    >
      <Field label={t("projectPage.tickets.title")} error={error}>
        <FormTextInput
          size="md"
          testID="project-ticket-title"
          accessibilityLabel={t("projectPage.tickets.title")}
          initialValue={title}
          onChangeText={setTitle}
          editable={!saving}
          autoFocus={!existing}
        />
      </Field>
      <Field label={t("projectPage.tickets.description")}>
        <FormTextInput
          size="md"
          testID="project-ticket-description"
          accessibilityLabel={t("projectPage.tickets.description")}
          initialValue={description}
          onChangeText={setDescription}
          editable={!saving}
          multiline
          numberOfLines={6}
        />
      </Field>
      <Field label={t("projectPage.tickets.labels")}>
        <LabelPicker known={group.labels} selected={labels} onChange={setLabels} />
      </Field>
      <Field label={t("projectPage.tickets.statusLabel")}>
        <SegmentedControl
          options={statusOptions}
          value={status}
          onValueChange={setStatus}
          testID="project-ticket-status"
        />
      </Field>
    </AdaptiveModalSheet>
  );
}

/**
 * Starting a ticket: which of the project's repositories the work changes (all, to begin with).
 * Each gets a worktree on the ticket's branch; the others are there to be read.
 */
function StartTicketSheet({
  group,
  ticket,
  onClose,
}: {
  group: ProjectGroupView;
  ticket: ProjectTicket;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const start = useStartTicket();
  const serverIds = useMemo(() => [group.serverId], [group.serverId]);
  const repositories = useHostProjects(serverIds);
  const members = useMemo(
    () =>
      repositories.flatMap((repository) => {
        const placement = repository.hosts.find((host) => host.serverId === group.serverId);
        return placement && repository.groupKey === group.key
          ? [
              {
                key: repository.viewKey,
                name: repository.projectName,
                path: "",
                projectId: placement.projectId,
                inGroup: false,
              },
            ]
          : [];
      }),
    [repositories, group.serverId, group.key],
  );
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = members.filter((member) => !unticked.has(member.projectId));
  const toggle = useCallback((projectId: string) => {
    setUnticked((current) => {
      const next = new Set(current);
      if (!next.delete(projectId)) next.add(projectId);
      return next;
    });
  }, []);
  const handleStart = useCallback(async () => {
    if (chosen.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await start({
        serverId: group.serverId,
        ticket,
        projectIds: chosen.map((member) => member.projectId),
      });
      onClose();
    } catch (failure) {
      setError(toErrorMessage(failure));
      setBusy(false);
    }
  }, [chosen, group.serverId, onClose, start, ticket]);

  const header = useMemo<SheetHeader>(() => ({ title: t("projectPage.tickets.startTitle") }), [t]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <View style={styles.footerSpacer} />
        <Button variant="secondary" onPress={onClose} disabled={busy}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          variant="default"
          onPress={handleStart}
          disabled={chosen.length === 0 || busy}
          loading={busy}
          testID="project-ticket-start-confirm"
        >
          {t("projectPage.tickets.start")}
        </Button>
      </View>
    ),
    [busy, chosen.length, handleStart, onClose, t],
  );

  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      footer={footer}
      desktopMaxWidth={480}
      testID="project-ticket-start-sheet"
    >
      <Text style={styles.cardTitle}>{ticket.title}</Text>
      <Field label={t("projectPage.tickets.startRepositories")} error={error}>
        {members.length === 0 ? (
          <Text style={styles.muted}>{t("projectPage.tickets.startNoRepository")}</Text>
        ) : (
          members.map((member) => (
            <RepositoryRow
              key={member.key}
              row={member}
              ticked={!unticked.has(member.projectId)}
              onMove={toggle}
            />
          ))
        )}
      </Field>
      <Text style={styles.muted}>{t("projectPage.tickets.startHint")}</Text>
    </AdaptiveModalSheet>
  );
}

/**
 * The project's labels as chips to tick, and a field that makes a new one. A new label shows with
 * the grey of an unknown colour until the ticket is saved and the project gives it one.
 */
function LabelPicker({
  known,
  selected,
  onChange,
}: {
  known: readonly ProjectLabel[];
  selected: readonly string[];
  onChange: (labels: string[]) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const chips = useMemo(() => {
    const names = known.map((label) => label.name);
    for (const name of selected) {
      if (!names.some((other) => other.toLowerCase() === name.toLowerCase())) names.push(name);
    }
    return names;
  }, [known, selected]);
  const hues = useMemo(
    () => new Map(known.map((label) => [label.name.toLowerCase(), label.hue])),
    [known],
  );
  const toggle = useCallback(
    (name: string) => {
      const on = selected.some((other) => other.toLowerCase() === name.toLowerCase());
      onChange(
        on
          ? selected.filter((other) => other.toLowerCase() !== name.toLowerCase())
          : [...selected, name],
      );
    },
    [onChange, selected],
  );
  const addDraft = useCallback(() => {
    const name = draft.trim();
    if (!name) return;
    if (!selected.some((other) => other.toLowerCase() === name.toLowerCase())) {
      onChange([...selected, name]);
    }
    setDraft("");
    setResetKey((key) => key + 1);
  }, [draft, onChange, selected]);

  return (
    <View style={styles.labelPicker}>
      <View style={styles.labelChips}>
        {chips.map((name) => (
          <LabelChip
            key={name}
            name={name}
            hue={hues.get(name.toLowerCase())}
            on={selected.some((other) => other.toLowerCase() === name.toLowerCase())}
            onToggle={toggle}
          />
        ))}
      </View>
      <FormTextInput
        size="sm"
        testID="project-ticket-new-label"
        accessibilityLabel={t("projectPage.tickets.newLabel")}
        initialValue=""
        resetKey={resetKey}
        onChangeText={setDraft}
        onSubmitEditing={addDraft}
        placeholder={t("projectPage.tickets.newLabel")}
        autoCorrect={false}
        autoCapitalize="none"
      />
    </View>
  );
}

function LabelChip({
  name,
  hue,
  on,
  onToggle,
}: {
  name: string;
  hue?: number;
  on: boolean;
  onToggle: (name: string) => void;
}) {
  const handlePress = useCallback(() => onToggle(name), [name, onToggle]);
  const dot = useMemo(() => [styles.labelDot, { backgroundColor: labelColor(hue) }], [hue]);
  return (
    <Pressable
      style={on ? chipOnStyle : chipStyle}
      onPress={handlePress}
      accessibilityRole="checkbox"
      accessibilityState={on ? CHECKED : UNCHECKED}
      testID={`project-ticket-label-${name}`}
    >
      <View style={dot} />
      <Text style={on ? styles.chipTextOn : styles.chipText}>{name}</Text>
    </Pressable>
  );
}

function chipStyle({ hovered = false }: { hovered?: boolean }) {
  return [styles.chip, hovered && styles.cardHovered];
}

function chipOnStyle({ hovered = false }: { hovered?: boolean }) {
  return [styles.chip, styles.chipOn, hovered && styles.cardHovered];
}

/** The project's conversations: every workspace of its repositories, ticket work included. */
function ConversationList({ group }: { group: ProjectGroupView }) {
  const { t } = useTranslation();
  const toast = useToast();
  const startConversation = useStartProjectConversation();
  const serverIds = useMemo(() => [group.serverId], [group.serverId]);
  const repositories = useHostProjects(serverIds);
  const rows = useMemo(
    () =>
      repositories
        .filter((repository) => repository.groupKey === group.key)
        .flatMap((repository) =>
          repository.workspaceKeys.map((key) => ({
            key,
            workspaceId: key.slice(group.serverId.length + 1),
            repository: repository.projectName,
          })),
        ),
    [repositories, group.key, group.serverId],
  );
  const handleNew = useCallback(() => {
    startConversation({
      serverId: group.serverId,
      groupId: group.groupId,
      projectName: group.name,
    }).catch((error) => toast.error(toErrorMessage(error)));
  }, [group.groupId, group.name, group.serverId, startConversation, toast]);

  return (
    <ScrollView contentContainerStyle={styles.repositories}>
      <View style={styles.boardBar}>
        <Text style={styles.muted}>{t("projectPage.conversations.hint")}</Text>
        <Button variant="default" onPress={handleNew} testID="project-conversation-new">
          {t("projectPage.conversations.new")}
        </Button>
      </View>
      {rows.length === 0 ? (
        <Text style={styles.muted}>{t("projectPage.conversations.none")}</Text>
      ) : (
        rows.map((row) => (
          <ConversationRow
            key={row.key}
            serverId={group.serverId}
            workspaceId={row.workspaceId}
            repository={row.repository}
          />
        ))
      )}
    </ScrollView>
  );
}

function ConversationRow({
  serverId,
  workspaceId,
  repository,
}: {
  serverId: string;
  workspaceId: string;
  repository: string;
}) {
  const { i18n } = useTranslation();
  const fields = useWorkspaceFields(serverId, workspaceId, (workspace) => ({
    name: workspace.title || workspace.name,
    status: workspace.status,
    at: (workspace.lastUserMessageAt ?? workspace.createdAt)?.toISOString() ?? null,
  }));
  const handlePress = useCallback(() => {
    router.navigate(buildHostWorkspaceRoute(serverId, workspaceId) as Href);
  }, [serverId, workspaceId]);
  if (!fields) return null;
  return (
    <Pressable
      style={rowStyle}
      onPress={handlePress}
      accessibilityRole="link"
      testID={`project-conversation-${workspaceId}`}
    >
      <View style={styles.rowText}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {fields.name}
        </Text>
        <Text style={styles.muted} numberOfLines={1}>
          {repository}
        </Text>
      </View>
      {fields.at ? <Text style={styles.muted}>{shortDate(fields.at, i18n.language)}</Text> : null}
    </Pressable>
  );
}

/** The host's repositories, ticked when they are in this project; a press moves one in or out. */
function RepositoryList({ group }: { group: ProjectGroupView }) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = useProjectGroupActions();
  const serverIds = useMemo(() => [group.serverId], [group.serverId]);
  const repositories = useHostProjects(serverIds);
  const rows = useMemo(
    () =>
      repositories.flatMap((repository) => {
        const placement = repository.hosts.find((host) => host.serverId === group.serverId);
        return placement
          ? [
              {
                key: repository.viewKey,
                name: repository.projectName,
                path: repository.iconWorkingDir,
                projectId: placement.projectId,
                inGroup: repository.groupKey === group.key,
              },
            ]
          : [];
      }),
    [repositories, group.serverId, group.key],
  );
  const move = useCallback(
    (projectId: string, inGroup: boolean) => {
      actions
        .move(group.serverId, projectId, inGroup ? null : group)
        .catch((error) => toast.error(toErrorMessage(error)));
    },
    [actions, group, toast],
  );

  const openAddRepository = useOpenAddProject();
  const handleAdd = useCallback(
    () => openAddRepository(group.serverId, group.groupId),
    [group.groupId, group.serverId, openAddRepository],
  );

  return (
    <ScrollView contentContainerStyle={styles.repositories}>
      <View style={styles.boardBar}>
        <Text style={styles.muted}>{t("projectPage.repositories.hint")}</Text>
        <Button variant="default" onPress={handleAdd} testID="project-repository-add">
          {t("projectPage.repositories.add")}
        </Button>
      </View>
      {rows.length === 0 ? (
        <Text style={styles.muted}>{t("projectPage.repositories.none")}</Text>
      ) : null}
      {rows.map((row) => (
        <RepositoryRow key={row.key} row={row} onMove={move} />
      ))}
    </ScrollView>
  );
}

function RepositoryRow({
  row,
  ticked,
  onMove,
}: {
  row: { key: string; name: string; path: string; projectId: string; inGroup: boolean };
  /** Overrides `row.inGroup` as the tick, for a list that ticks something else. */
  ticked?: boolean;
  onMove: (projectId: string, inGroup: boolean) => void;
}) {
  const on = ticked ?? row.inGroup;
  const handlePress = useCallback(() => onMove(row.projectId, on), [onMove, on, row.projectId]);
  return (
    <Pressable
      style={rowStyle}
      onPress={handlePress}
      accessibilityRole="checkbox"
      accessibilityState={on ? CHECKED : UNCHECKED}
      testID={`project-repository-${row.key}`}
    >
      <View style={[styles.checkbox, on && styles.checkboxOn]}>
        {on ? <DensityIcon icon={Check} size="xs" color="foreground" /> : null}
      </View>
      <View style={styles.rowText}>
        <Text style={styles.cardTitle}>{row.name}</Text>
        {row.path ? (
          <Text style={styles.muted} numberOfLines={1}>
            {row.path}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const CHECKED = { checked: true };
const UNCHECKED = { checked: false };

function rowStyle({ hovered = false }: { hovered?: boolean }) {
  return [styles.row, hovered && styles.cardHovered];
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  body: {
    flex: 1,
    padding: theme.spacing[4],
    gap: theme.spacing[4],
  },
  tabs: {
    alignSelf: "flex-start",
  },
  spinner: {
    color: theme.colors.foregroundMuted,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  board: {
    flex: 1,
    gap: theme.spacing[3],
  },
  boardBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  barActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  cardHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  cardTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  error: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
  },
  repositories: {
    gap: theme.spacing[2],
    maxWidth: 640,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxOn: {
    backgroundColor: theme.colors.surface2,
  },
  labelPicker: {
    gap: theme.spacing[2],
  },
  labelChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
  },
  chip: {
    height: 26,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 13,
  },
  chipOn: {
    backgroundColor: theme.colors.surface2,
    borderColor: theme.colors.borderAccent,
  },
  chipText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  chipTextOn: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  labelDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  footer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  footerSpacer: {
    flex: 1,
  },
}));
