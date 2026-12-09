import { useCallback, useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { router, type Href } from "expo-router";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Folder from "lucide-react-native/icons/folder";
import FolderPlus from "lucide-react-native/icons/folder-plus";
import LayoutList from "lucide-react-native/icons/layout-list";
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
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useToast } from "@/contexts/toast-context";
import { useOpenAddProject } from "@/hooks/use-open-add-project";
import type {
  SidebarProjectEntry,
  SidebarWorkspacePlacement,
} from "@/hooks/use-sidebar-workspaces-list";
import { useProjectGroupActions, type ProjectGroupView } from "@/projects/project-groups";
import { confirmDialog } from "@/utils/confirm-dialog";
import { toErrorMessage } from "@/utils/error-messages";
import {
  buildNewWorkspaceRoute,
  buildProjectGroupRoute,
  buildProjectSettingsRoute,
} from "@/utils/host-routes";
import { folderCollapseKey, groupCollapseKey, splitGroupsByFolder } from "./sidebar-project-groups";

// The top of the sidebar's project list: the user's projects, each with the conversations
// (workspaces) of its repositories under it. A project's name opens its page (tickets and
// repositories); its + starts a conversation in one of its repositories; its menu renames or
// deletes it. Repositories in no project stay in the list below.

type NameSheet =
  | { mode: "create"; serverId: string }
  | { mode: "rename"; group: ProjectGroupView }
  | { mode: "folder"; group: ProjectGroupView }
  | { mode: "renameFolder"; folder: string };

/** The user's projects, above the repositories that are in none. */
export function SidebarProjectGroupSection({
  groups,
  byGroup,
  defaultServerId,
  collapsedKeys,
  activeGroupKey,
  onToggleCollapsed,
  renderWorkspace,
  onNavigate,
}: {
  groups: readonly ProjectGroupView[];
  /** Each project's repositories, by project key. */
  byGroup: ReadonlyMap<string, SidebarProjectEntry[]>;
  /** The host a new project is made on; null hides the control. */
  defaultServerId: string | null;
  collapsedKeys: ReadonlySet<string>;
  /** The project whose page is open, drawn as selected. */
  activeGroupKey: string | null;
  onToggleCollapsed: (key: string) => void;
  renderWorkspace: (workspace: SidebarWorkspacePlacement) => ReactElement;
  /** Called before leaving for a project page or a new conversation (closes a compact sidebar). */
  onNavigate?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const [nameSheet, setNameSheet] = useState<NameSheet | null>(null);
  const closeSheet = useCallback(() => setNameSheet(null), []);
  const openCreate = useCallback(() => {
    if (defaultServerId) setNameSheet({ mode: "create", serverId: defaultServerId });
  }, [defaultServerId]);

  const { folders, loose } = useMemo(() => splitGroupsByFolder(groups), [groups]);
  const folderNames = useMemo(() => folders.map((folder) => folder.name), [folders]);
  const renderGroup = (group: ProjectGroupView) => {
    const repositories = byGroup.get(group.key) ?? [];
    const workspaces = repositories.flatMap((repository) => repository.workspaces);
    const collapsed = collapsedKeys.has(groupCollapseKey(group.key));
    return (
      <View key={group.key} testID={`sidebar-project-group-${group.groupId}`}>
        <ProjectGroupRow
          group={group}
          collapsed={collapsed}
          selected={group.key === activeGroupKey}
          repositories={repositories}
          onToggleCollapsed={onToggleCollapsed}
          onSheet={setNameSheet}
          onNavigate={onNavigate}
        />
        {collapsed ? null : (
          <View style={styles.members}>
            {repositories.map((repository) => (
              <RepositoryRow
                key={repository.viewKey}
                repository={repository}
                serverId={group.serverId}
                onNavigate={onNavigate}
              />
            ))}
            {repositories.length > 0 && workspaces.length > 0 ? (
              <View style={styles.divider} />
            ) : null}
            {workspaces.length > 0 ? (
              workspaces.map((workspace) => (
                <View key={workspace.workspaceKey}>{renderWorkspace(workspace)}</View>
              ))
            ) : (
              <Text style={styles.empty}>
                {repositories.length > 0
                  ? t("sidebar.projectGroups.noConversation")
                  : t("sidebar.projectGroups.empty")}
              </Text>
            )}
          </View>
        )}
      </View>
    );
  };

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
      {folders.map((folder) => {
        const folded = collapsedKeys.has(folderCollapseKey(folder.name));
        return (
          <View key={folder.name} testID={`sidebar-project-folder-${folder.name}`}>
            <FolderRow
              name={folder.name}
              count={folder.groups.length}
              collapsed={folded}
              groups={groups}
              onToggleCollapsed={onToggleCollapsed}
              onSheet={setNameSheet}
            />
            {folded ? null : (
              <View style={styles.folderMembers}>{folder.groups.map(renderGroup)}</View>
            )}
          </View>
        );
      })}
      {loose.map(renderGroup)}
      {nameSheet ? (
        <ProjectGroupNameSheet
          sheet={nameSheet}
          groups={groups}
          folderNames={folderNames}
          onClose={closeSheet}
        />
      ) : null}
    </View>
  );
}

function ProjectGroupRow({
  group,
  collapsed,
  selected,
  repositories,
  onToggleCollapsed,
  onSheet,
  onNavigate,
}: {
  group: ProjectGroupView;
  collapsed: boolean;
  selected: boolean;
  repositories: readonly SidebarProjectEntry[];
  onToggleCollapsed: (key: string) => void;
  onSheet: (sheet: NameSheet) => void;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = useProjectGroupActions();
  const handleToggle = useCallback(
    () => onToggleCollapsed(groupCollapseKey(group.key)),
    [group.key, onToggleCollapsed],
  );
  const openPage = useCallback(() => {
    onNavigate?.();
    router.navigate(buildProjectGroupRoute(group.serverId, group.groupId) as Href);
  }, [group.groupId, group.serverId, onNavigate]);
  const startIn = useCallback(
    (repository: SidebarProjectEntry) => {
      const placement = repository.hosts.find((host) => host.serverId === group.serverId);
      if (!placement) return;
      onNavigate?.();
      router.navigate(
        buildNewWorkspaceRoute({
          serverId: group.serverId,
          sourceDirectory: placement.iconWorkingDir,
          displayName: repository.projectName,
          projectId: placement.projectId,
        }) as Href,
      );
    },
    [group.serverId, onNavigate],
  );
  const openAddRepository = useOpenAddProject();
  const addRepository = useCallback(
    () => openAddRepository(group.serverId, group.groupId),
    [group.groupId, group.serverId, openAddRepository],
  );
  const handleRename = useCallback(() => onSheet({ mode: "rename", group }), [group, onSheet]);
  const handleMove = useCallback(() => onSheet({ mode: "folder", group }), [group, onSheet]);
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
    <View style={[styles.row, selected && styles.rowSelected]}>
      <Pressable
        style={iconButtonStyle}
        onPress={handleToggle}
        accessibilityRole="button"
        accessibilityLabel={
          collapsed ? t("sidebar.projectGroups.expand") : t("sidebar.projectGroups.collapse")
        }
        testID={`sidebar-project-group-toggle-${group.groupId}`}
      >
        <DensityIcon
          icon={collapsed ? ChevronRight : ChevronDown}
          size="xs"
          color="foregroundMuted"
        />
      </Pressable>
      <Pressable
        style={styles.title}
        onPress={openPage}
        accessibilityRole="link"
        testID={`sidebar-project-group-open-${group.groupId}`}
      >
        <Text style={styles.titleText} numberOfLines={1}>
          {group.name}
        </Text>
      </Pressable>
      <DropdownMenu compactMode="sheet">
        <DropdownMenuTrigger
          style={iconButtonStyle}
          accessibilityLabel={t("sidebar.projectGroups.newConversation")}
          testID={`sidebar-project-group-start-${group.groupId}`}
        >
          <DensityIcon icon={Plus} size="xs" color="foregroundMuted" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          width={260}
          sheetTitle={t("sidebar.projectGroups.newConversation")}
        >
          <DropdownMenuLabel>{t("sidebar.projectGroups.newConversationIn")}</DropdownMenuLabel>
          {repositories.map((repository) => (
            <StartInRepositoryItem
              key={repository.viewKey}
              repository={repository}
              onStart={startIn}
            />
          ))}
          {repositories.length > 0 ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem leading={folderPlusIcon} onSelect={addRepository}>
            {t("sidebar.projectGroups.addRepository")}
          </DropdownMenuItem>
          <DropdownMenuItem leading={openIcon} onSelect={openPage}>
            {t("sidebar.projectGroups.chooseRepositories")}
          </DropdownMenuItem>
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
          <DropdownMenuItem leading={openIcon} onSelect={openPage}>
            {t("sidebar.projectGroups.open")}
          </DropdownMenuItem>
          <DropdownMenuItem leading={pencilIcon} onSelect={handleRename}>
            {t("sidebar.projectGroups.rename")}
          </DropdownMenuItem>
          <DropdownMenuItem leading={folderIcon} onSelect={handleMove}>
            {t("sidebar.projectGroups.moveToFolder")}
          </DropdownMenuItem>
          <DropdownMenuItem leading={trashIcon} onSelect={handleDelete} destructive>
            {t("sidebar.projectGroups.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}

const folderIcon = <DensityIcon icon={Folder} size="xs" color="foregroundMuted" />;
const folderPlusIcon = <DensityIcon icon={FolderPlus} size="xs" color="foregroundMuted" />;
const openIcon = <DensityIcon icon={LayoutList} size="xs" color="foregroundMuted" />;
const pencilIcon = <DensityIcon icon={Pencil} size="xs" color="foregroundMuted" />;
const trashIcon = <DensityIcon icon={Trash2} size="xs" color="foregroundMuted" />;

/** A sidebar folder of projects: it folds them away, and its menu renames or removes it. */
function FolderRow({
  name,
  count,
  collapsed,
  groups,
  onToggleCollapsed,
  onSheet,
}: {
  name: string;
  count: number;
  collapsed: boolean;
  groups: readonly ProjectGroupView[];
  onToggleCollapsed: (key: string) => void;
  onSheet: (sheet: NameSheet) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = useProjectGroupActions();
  const handleToggle = useCallback(
    () => onToggleCollapsed(folderCollapseKey(name)),
    [name, onToggleCollapsed],
  );
  const handleRename = useCallback(
    () => onSheet({ mode: "renameFolder", folder: name }),
    [name, onSheet],
  );
  const handleRemove = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("sidebar.projectGroups.removeFolderTitle", { name }),
      message: t("sidebar.projectGroups.removeFolderMessage"),
      confirmLabel: t("sidebar.projectGroups.removeFolder"),
      cancelLabel: t("common.actions.cancel"),
    });
    if (!confirmed) return;
    actions.renameFolder(groups, name, null).catch((error) => toast.error(toErrorMessage(error)));
  }, [actions, groups, name, t, toast]);

  return (
    <View style={styles.folderRow}>
      <Pressable
        style={styles.folderToggle}
        onPress={handleToggle}
        accessibilityRole="button"
        accessibilityState={collapsed ? COLLAPSED : EXPANDED}
        testID={`sidebar-project-folder-toggle-${name}`}
      >
        <DensityIcon
          icon={collapsed ? ChevronRight : ChevronDown}
          size="xs"
          color="foregroundMuted"
        />
        <DensityIcon icon={Folder} size="xs" color="foregroundMuted" />
        <Text style={styles.folderName} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.folderCount}>{count}</Text>
      </Pressable>
      <DropdownMenu compactMode="sheet">
        <DropdownMenuTrigger
          style={iconButtonStyle}
          accessibilityLabel={t("sidebar.projectGroups.folderMenu")}
          testID={`sidebar-project-folder-menu-${name}`}
        >
          <DensityIcon icon={MoreVertical} size="xs" color="foregroundMuted" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" width={200} sheetTitle={name}>
          <DropdownMenuItem leading={pencilIcon} onSelect={handleRename}>
            {t("sidebar.projectGroups.renameFolder")}
          </DropdownMenuItem>
          <DropdownMenuItem leading={trashIcon} onSelect={handleRemove}>
            {t("sidebar.projectGroups.removeFolder")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}

const COLLAPSED = { expanded: false };
const EXPANDED = { expanded: true };

/** One of a project's repositories, a quiet line above its conversations; it opens its settings. */
function RepositoryRow({
  repository,
  serverId,
  onNavigate,
}: {
  repository: SidebarProjectEntry;
  serverId: string;
  onNavigate?: () => void;
}) {
  const placement = repository.hosts.find((host) => host.serverId === serverId);
  const handlePress = useCallback(() => {
    if (!placement) return;
    onNavigate?.();
    router.navigate(buildProjectSettingsRoute(serverId, placement.projectId) as Href);
  }, [onNavigate, placement, serverId]);
  return (
    <Pressable
      style={repositoryRowStyle}
      onPress={handlePress}
      accessibilityRole="link"
      testID={`sidebar-project-group-repository-${repository.viewKey}`}
    >
      <DensityIcon icon={Folder} size="xs" color="foregroundMuted" />
      <Text style={styles.repositoryName} numberOfLines={1}>
        {repository.projectName}
      </Text>
    </Pressable>
  );
}

function repositoryRowStyle({
  hovered = false,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.repositoryRow, hovered && styles.iconButtonHovered];
}

/** "New conversation in" one of the project's repositories. */
function StartInRepositoryItem({
  repository,
  onStart,
}: {
  repository: SidebarProjectEntry;
  onStart: (repository: SidebarProjectEntry) => void;
}) {
  const handleSelect = useCallback(() => onStart(repository), [onStart, repository]);
  return (
    <DropdownMenuItem
      onSelect={handleSelect}
      testID={`sidebar-project-group-start-in-${repository.viewKey}`}
    >
      {repository.projectName}
    </DropdownMenuItem>
  );
}

/**
 * Asks for a name: a new project's, a project's new name, the folder to move a project to (with
 * the existing folders as shortcuts and a way back to the top level), or a folder's new name.
 */
function ProjectGroupNameSheet({
  sheet,
  groups,
  folderNames,
  onClose,
}: {
  sheet: NameSheet;
  groups: readonly ProjectGroupView[];
  folderNames: readonly string[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const actions = useProjectGroupActions();
  const initial = initialName(sheet);
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const canSave = name.trim().length > 0 && name.trim() !== initial && !saving;

  const apply = useCallback(
    async (value: string | null) => {
      setSaving(true);
      try {
        if (sheet.mode === "create") await actions.create(sheet.serverId, value ?? "");
        else if (sheet.mode === "rename") await actions.rename(sheet.group, value ?? "");
        else if (sheet.mode === "folder") await actions.setFolder(sheet.group, value);
        else await actions.renameFolder(groups, sheet.folder, value);
        onClose();
      } catch (failure) {
        setError(toErrorMessage(failure));
        setSaving(false);
      }
    },
    [actions, groups, onClose, sheet],
  );
  const handleSave = useCallback(() => {
    if (canSave) void apply(name.trim());
  }, [apply, canSave, name]);

  const handleChange = useCallback((text: string) => {
    setName(text);
    setError(null);
  }, []);

  const header = useMemo<SheetHeader>(
    () => ({ title: t(SHEET_TITLES[sheet.mode]) }),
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
  const moving = sheet.mode === "folder" ? sheet.group : null;

  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      footer={footer}
      desktopMaxWidth={400}
      testID="project-group-name-sheet"
    >
      {moving ? (
        <View style={styles.folderChoices}>
          {folderNames
            .filter((folder) => folder !== moving.folder)
            .map((folder) => (
              <FolderChoice key={folder} folder={folder} disabled={saving} onChoose={apply} />
            ))}
          {moving.folder ? <FolderChoice folder={null} disabled={saving} onChoose={apply} /> : null}
        </View>
      ) : null}
      <Field
        label={moving ? t("sidebar.projectGroups.newFolder") : t("sidebar.projectGroups.name")}
        error={error}
      >
        <FormTextInput
          size="md"
          testID="project-group-name"
          accessibilityLabel={t("sidebar.projectGroups.name")}
          initialValue={initial}
          onChangeText={handleChange}
          onSubmitEditing={handleSave}
          placeholder={
            moving
              ? t("sidebar.projectGroups.folderPlaceholder")
              : t("sidebar.projectGroups.namePlaceholder")
          }
          editable={!saving}
          autoFocus
        />
      </Field>
    </AdaptiveModalSheet>
  );
}

/** What the name field starts with: the current name when renaming, nothing otherwise. */
function initialName(sheet: NameSheet): string {
  if (sheet.mode === "rename") return sheet.group.name;
  if (sheet.mode === "renameFolder") return sheet.folder;
  return "";
}

const SHEET_TITLES = {
  create: "sidebar.projectGroups.new",
  rename: "sidebar.projectGroups.renameTitle",
  folder: "sidebar.projectGroups.moveToFolder",
  renameFolder: "sidebar.projectGroups.renameFolder",
} as const;

/** An existing folder to move a project to, or the top level when `folder` is null. */
function FolderChoice({
  folder,
  disabled,
  onChoose,
}: {
  folder: string | null;
  disabled: boolean;
  onChoose: (folder: string | null) => void;
}) {
  const { t } = useTranslation();
  const handlePress = useCallback(() => onChoose(folder), [folder, onChoose]);
  return (
    <Button
      variant="outline"
      onPress={handlePress}
      disabled={disabled}
      testID={`project-group-folder-choice-${folder ?? "none"}`}
    >
      {folder ?? t("sidebar.projectGroups.noFolder")}
    </Button>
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
  folderRow: {
    minHeight: 30,
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 4,
    borderRadius: theme.borderRadius.lg,
  },
  folderToggle: {
    flex: 1,
    minWidth: 0,
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingLeft: 4,
  },
  folderName: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  folderCount: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  folderMembers: {
    paddingLeft: theme.spacing[3],
  },
  folderChoices: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[3],
  },
  members: {
    paddingLeft: theme.spacing[2],
    paddingBottom: theme.spacing[2],
  },
  repositoryRow: {
    minHeight: 26,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingLeft: theme.spacing[2],
    paddingRight: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  repositoryName: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  divider: {
    height: 1,
    marginVertical: theme.spacing[1],
    marginHorizontal: theme.spacing[2],
    backgroundColor: theme.colors.border,
  },
  row: {
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingRight: 4,
    borderRadius: theme.borderRadius.lg,
  },
  rowSelected: {
    backgroundColor: theme.colors.surfaceSidebarSelected,
  },
  title: {
    flex: 1,
    minWidth: 0,
    alignSelf: "stretch",
    justifyContent: "center",
  },
  titleText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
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
