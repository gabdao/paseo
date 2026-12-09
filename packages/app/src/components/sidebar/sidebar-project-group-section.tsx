import { useCallback, useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import FolderPlus from "lucide-react-native/icons/folder-plus";
import MoreVertical from "lucide-react-native/icons/ellipsis-vertical";
import Pencil from "lucide-react-native/icons/pencil";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { SidebarSectionHeader } from "@/components/sidebar/sidebar-section-header";
import { Button } from "@/components/ui/button";
import { DensityIcon } from "@/components/ui/density-icon";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useToast } from "@/contexts/toast-context";
import type { SidebarProjectEntry } from "@/hooks/use-sidebar-workspaces-list";
import { useProjectGroupActions, type ProjectGroupView } from "@/projects/project-groups";
import { confirmDialog } from "@/utils/confirm-dialog";
import { toErrorMessage } from "@/utils/error-messages";
import { groupCollapseKey } from "./sidebar-project-groups";

// The top of the sidebar's project list: the user's projects, each a named group of repositories
// with its repositories under it, and the controls to make, rename and delete a project and to
// choose which repositories it holds. Repositories in no project stay in the list below.

type NameSheet = { mode: "create"; serverId: string } | { mode: "rename"; group: ProjectGroupView };

/** The user's projects, above the repositories that are in none. */
export function SidebarProjectGroupSection({
  groups,
  byGroup,
  repositories,
  defaultServerId,
  collapsedKeys,
  onToggleCollapsed,
  renderRepository,
  onAddRepository,
}: {
  groups: readonly ProjectGroupView[];
  byGroup: ReadonlyMap<string, SidebarProjectEntry[]>;
  /** Every repository the sidebar knows, the candidates a project can take in. */
  repositories: readonly SidebarProjectEntry[];
  /** The host a new project is made on; null hides the control. */
  defaultServerId: string | null;
  collapsedKeys: ReadonlySet<string>;
  onToggleCollapsed: (key: string) => void;
  renderRepository: (repository: SidebarProjectEntry) => ReactElement;
  /** Opens Paseo's flow to add a repository to the host; absent hides the menu row. */
  onAddRepository?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const [nameSheet, setNameSheet] = useState<NameSheet | null>(null);
  const closeSheet = useCallback(() => setNameSheet(null), []);
  const openCreate = useCallback(() => {
    if (defaultServerId) setNameSheet({ mode: "create", serverId: defaultServerId });
  }, [defaultServerId]);

  if (!defaultServerId && groups.length === 0) return null;
  return (
    <View style={styles.section} testID="sidebar-project-groups">
      <SidebarSectionHeader title={t("sidebar.projectGroups.title")}>
        {defaultServerId ? (
          <HeaderIconButton
            icon={Plus}
            label={t("sidebar.projectGroups.new")}
            onPress={openCreate}
            testID="sidebar-project-group-new"
          />
        ) : null}
      </SidebarSectionHeader>
      {groups.map((group) => {
        const members = byGroup.get(group.key) ?? [];
        const collapsed = collapsedKeys.has(groupCollapseKey(group.key));
        return (
          <View key={group.key} testID={`sidebar-project-group-${group.groupId}`}>
            <ProjectGroupHeader
              group={group}
              collapsed={collapsed}
              repositories={repositories}
              onToggleCollapsed={onToggleCollapsed}
              onRename={setNameSheet}
              onAddRepository={onAddRepository}
            />
            {collapsed ? null : (
              <View style={styles.members}>
                {members.length > 0 ? (
                  members.map((repository) => (
                    <View key={repository.viewKey}>{renderRepository(repository)}</View>
                  ))
                ) : (
                  <Text style={styles.empty}>{t("sidebar.projectGroups.empty")}</Text>
                )}
              </View>
            )}
          </View>
        );
      })}
      {nameSheet ? <ProjectGroupNameSheet sheet={nameSheet} onClose={closeSheet} /> : null}
    </View>
  );
}

function ProjectGroupHeader({
  group,
  collapsed,
  repositories,
  onToggleCollapsed,
  onRename,
  onAddRepository,
}: {
  group: ProjectGroupView;
  collapsed: boolean;
  repositories: readonly SidebarProjectEntry[];
  onToggleCollapsed: (key: string) => void;
  onRename: (sheet: NameSheet) => void;
  onAddRepository?: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = useProjectGroupActions();
  const handleToggle = useCallback(
    () => onToggleCollapsed(groupCollapseKey(group.key)),
    [group.key, onToggleCollapsed],
  );
  // The repositories of the project's host, each with its id there, ticked when in this project.
  const candidates = useMemo(
    () =>
      repositories.flatMap((repository) => {
        const placement = repository.hosts.find((host) => host.serverId === group.serverId);
        return placement
          ? [
              {
                repository,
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
  const handleRename = useCallback(() => onRename({ mode: "rename", group }), [group, onRename]);
  const handleDelete = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("sidebar.projectGroups.deleteTitle", { name: group.name }),
      message: t("sidebar.projectGroups.deleteMessage"),
      confirmLabel: t("sidebar.projectGroups.delete"),
      cancelLabel: t("common.actions.cancel"),
      destructive: true,
    });
    if (!confirmed) return;
    actions.remove(group).catch((error) => toast.error(toErrorMessage(error)));
  }, [actions, group, t, toast]);

  return (
    <SidebarSectionHeader title={group.name} collapsed={collapsed} onToggle={handleToggle}>
      <DropdownMenu compactMode="sheet">
        <DropdownMenuTrigger
          style={iconButtonStyle}
          accessibilityLabel={t("sidebar.projectGroups.repositories")}
          testID={`sidebar-project-group-add-${group.groupId}`}
        >
          <DensityIcon icon={Plus} size="xs" color="foregroundMuted" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          width={260}
          sheetTitle={t("sidebar.projectGroups.repositories")}
        >
          <DropdownMenuLabel>{t("sidebar.projectGroups.repositories")}</DropdownMenuLabel>
          {candidates.map(({ repository, projectId, inGroup }) => (
            <RepositoryCheckboxItem
              key={repository.viewKey}
              repository={repository}
              projectId={projectId}
              inGroup={inGroup}
              onMove={move}
            />
          ))}
          {onAddRepository ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem leading={folderPlusIcon} onSelect={onAddRepository}>
                {t("sidebar.projectGroups.addRepository")}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu compactMode="sheet">
        <DropdownMenuTrigger
          style={iconButtonStyle}
          accessibilityLabel={t("sidebar.projectGroups.menu")}
          testID={`sidebar-project-group-menu-${group.groupId}`}
        >
          <DensityIcon icon={MoreVertical} size="xs" color="foregroundMuted" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" width={200} sheetTitle={group.name}>
          <DropdownMenuItem leading={pencilIcon} onSelect={handleRename}>
            {t("sidebar.projectGroups.rename")}
          </DropdownMenuItem>
          <DropdownMenuItem leading={trashIcon} onSelect={handleDelete} destructive>
            {t("sidebar.projectGroups.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarSectionHeader>
  );
}

const folderPlusIcon = <DensityIcon icon={FolderPlus} size="xs" color="foregroundMuted" />;
const pencilIcon = <DensityIcon icon={Pencil} size="xs" color="foregroundMuted" />;
const trashIcon = <DensityIcon icon={Trash2} size="xs" color="foregroundMuted" />;

/** A repository of the project's host, ticked when it is in the project; a press moves it. */
function RepositoryCheckboxItem({
  repository,
  projectId,
  inGroup,
  onMove,
}: {
  repository: SidebarProjectEntry;
  projectId: string;
  inGroup: boolean;
  onMove: (projectId: string, inGroup: boolean) => void;
}) {
  const handleToggle = useCallback(() => onMove(projectId, inGroup), [inGroup, onMove, projectId]);
  return (
    <DropdownMenuCheckboxItem
      checked={inGroup}
      onToggle={handleToggle}
      testID={`sidebar-project-group-repo-${repository.viewKey}`}
    >
      {repository.projectName}
    </DropdownMenuCheckboxItem>
  );
}

/** Asks for a project's name, to make the project or to rename it. */
function ProjectGroupNameSheet({ sheet, onClose }: { sheet: NameSheet; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useProjectGroupActions();
  const initial = sheet.mode === "rename" ? sheet.group.name : "";
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const canSave = name.trim().length > 0 && name.trim() !== initial && !saving;

  const handleSave = useCallback(async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      if (sheet.mode === "create") await actions.create(sheet.serverId, name);
      else await actions.rename(sheet.group, name);
      onClose();
    } catch (failure) {
      setError(toErrorMessage(failure));
      setSaving(false);
    }
  }, [actions, canSave, name, onClose, sheet]);

  const handleChange = useCallback((text: string) => {
    setName(text);
    setError(null);
  }, []);

  const header = useMemo<SheetHeader>(
    () => ({
      title:
        sheet.mode === "create"
          ? t("sidebar.projectGroups.new")
          : t("sidebar.projectGroups.renameTitle"),
    }),
    [sheet.mode, t],
  );
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Button variant="secondary" onPress={onClose} disabled={saving}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          variant="default"
          onPress={handleSave}
          disabled={!canSave}
          loading={saving}
          testID="project-group-name-save"
        >
          {sheet.mode === "create"
            ? t("sidebar.projectGroups.create")
            : t("sidebar.projectGroups.save")}
        </Button>
      </View>
    ),
    [canSave, handleSave, onClose, saving, sheet.mode, t],
  );

  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      footer={footer}
      desktopMaxWidth={400}
      testID="project-group-name-sheet"
    >
      <Field label={t("sidebar.projectGroups.name")} error={error}>
        <FormTextInput
          size="md"
          testID="project-group-name"
          accessibilityLabel={t("sidebar.projectGroups.name")}
          initialValue={initial}
          onChangeText={handleChange}
          onSubmitEditing={handleSave}
          placeholder={t("sidebar.projectGroups.namePlaceholder")}
          editable={!saving}
          autoFocus
        />
      </Field>
    </AdaptiveModalSheet>
  );
}

function HeaderIconButton({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: typeof Plus;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      style={iconButtonStyle}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <DensityIcon icon={icon} size="xs" color="foregroundMuted" />
    </Pressable>
  );
}

function iconButtonStyle({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.iconButton, hovered && styles.iconButtonHovered];
}

const styles = StyleSheet.create((theme) => ({
  section: {
    marginBottom: theme.spacing[2],
  },
  members: {
    paddingLeft: theme.spacing[3],
    paddingBottom: theme.spacing[2],
  },
  empty: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingLeft: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
  iconButton: {
    width: 24,
    height: 24,
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  iconButtonHovered: {
    backgroundColor: theme.colors.interactionHighlight,
  },
  footer: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
}));
