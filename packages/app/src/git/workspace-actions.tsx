import { useCallback, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import FolderGit2 from "lucide-react-native/icons/folder-git-2";
import { BranchSwitcher } from "@/components/branch-switcher";
import { DensityIcon } from "@/components/ui/density-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GitActionsSplitButton } from "@/git/actions-split-button";
import { GIT_ACTION_ICONS } from "@/git/action-icons";
import { useGitActions } from "@/git/use-actions";
import { useCheckoutStatusQuery } from "@/git/use-status-query";
import {
  useChosenRepository,
  useFolderRepositories,
  type FolderRepository,
} from "@/panels/changes/repository-choice";

// The workspace header's git controls: the branch and its switcher, and the commit / push / pull
// request actions. In a folder holding several repositories (a project's or a ticket's), they act
// on one repository, picked here or in the Changes panel: the two pickers are the same choice.

interface WorkspaceActionsProps {
  serverId: string;
  workspaceId: string;
  cwd: string;
}

export function WorkspaceActions({ serverId, workspaceId, cwd }: WorkspaceActionsProps) {
  const repositories = useFolderRepositories(serverId, cwd);
  const [chosenName, chooseRepository] = useChosenRepository(`${serverId}:${workspaceId}`);
  const repository =
    repositories.find((candidate) => candidate.name === chosenName) ?? repositories[0] ?? null;
  const gitCwd = repository?.path ?? cwd;
  const { gitActions } = useGitActions({
    serverId,
    workspaceId,
    cwd: gitCwd,
    icons: GIT_ACTION_ICONS,
  });
  const { status } = useCheckoutStatusQuery({ serverId, cwd: gitCwd });
  const branch = status?.isGit ? (status.currentBranch ?? null) : null;

  return (
    <View style={styles.row}>
      {repository ? (
        <RepositoryPicker
          repositories={repositories}
          chosen={repository}
          onChoose={chooseRepository}
        />
      ) : null}
      {status?.isGit ? (
        <BranchSwitcher
          key={gitCwd}
          currentBranchName={branch}
          serverId={serverId}
          workspaceId={workspaceId}
          workspaceDirectory={gitCwd}
          isGitCheckout
        />
      ) : null}
      <GitActionsSplitButton gitActions={gitActions} />
    </View>
  );
}

function RepositoryPicker({
  repositories,
  chosen,
  onChoose,
}: {
  repositories: readonly FolderRepository[];
  chosen: FolderRepository;
  onChoose: (name: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <DropdownMenu compactMode="sheet">
      <DropdownMenuTrigger
        style={triggerStyle}
        accessibilityLabel={t("workspace.git.repository")}
        testID="workspace-header-repository"
      >
        <DensityIcon icon={FolderGit2} size="xs" color="foregroundMuted" />
        <Text style={styles.label} numberOfLines={1}>
          {chosen.name}
        </Text>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" width={240} sheetTitle={t("workspace.git.repository")}>
        {repositories.map((repository) => (
          <RepositoryItem
            key={repository.path}
            repository={repository}
            selected={repository.path === chosen.path}
            onChoose={onChoose}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RepositoryItem({
  repository,
  selected,
  onChoose,
}: {
  repository: FolderRepository;
  selected: boolean;
  onChoose: (name: string) => void;
}) {
  const handleSelect = useCallback(() => onChoose(repository.name), [onChoose, repository.name]);
  return (
    <DropdownMenuItem selected={selected} showSelectedCheck onSelect={handleSelect}>
      {repository.name}
    </DropdownMenuItem>
  );
}

function triggerStyle({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.trigger, hovered && styles.triggerHovered];
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  trigger: {
    height: 28,
    maxWidth: 200,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  triggerHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
}));
