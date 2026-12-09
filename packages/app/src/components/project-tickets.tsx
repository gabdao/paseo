import { useCallback, useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View, type PressableStateCallbackType } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import type { ProjectLabel, ProjectTicket, ProjectTicketStatus } from "@getpaseo/protocol/messages";
import { DensityIcon } from "@/components/ui/density-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { shortDate } from "@/projects/ticket-dates";
import {
  groupTickets,
  TICKET_STATUS_ORDER,
  type TicketGroup,
  type TicketGrouping,
} from "@/projects/ticket-groups";
import type { Theme } from "@/styles/theme";

// A project's tickets, drawn the way the user's earlier app drew its tasks: a list of groups, by
// status or by label (projects/ticket-groups.ts), thin rows with a status glyph that changes the
// status, the title, the first label and the date; or a board with one column per group. The done
// group starts folded in the list: it is the longest and the least looked at.

export { TICKET_STATUS_ORDER } from "@/projects/ticket-groups";

/** The status glyph: an empty ring to do, a half-filled one in progress, a ticked disc done. */
export const TicketStatusIcon = withUnistyles(function TicketStatusIcon({
  status,
  size = 14,
  mutedColor,
  progressColor,
  doneColor,
}: {
  status: ProjectTicketStatus;
  size?: number;
  mutedColor: string;
  progressColor: string;
  doneColor: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 14 14" aria-hidden>
      {status === "done" ? (
        <>
          <Circle cx={7} cy={7} r={6.3} fill={doneColor} />
          <Path
            d="M4.4 7.1l1.8 1.8 3.5-3.6"
            fill="none"
            stroke="#fff"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : null}
      {status === "in_progress" ? (
        <>
          <Circle cx={7} cy={7} r={5.6} fill="none" stroke={progressColor} strokeWidth={1.4} />
          <Path d="M7 3.4A3.6 3.6 0 0 1 7 10.6Z" fill={progressColor} />
        </>
      ) : null}
      {status === "todo" ? (
        <Circle cx={7} cy={7} r={5.6} fill="none" stroke={mutedColor} strokeWidth={1.4} />
      ) : null}
    </Svg>
  );
});

const statusColors = (theme: Theme) => ({
  mutedColor: theme.colors.foregroundMuted,
  progressColor: theme.colors.palette.amber[500],
  doneColor: theme.colors.palette.green[600],
});

/** The glyph with its theme colours. */
export function StatusGlyph({ status, size }: { status: ProjectTicketStatus; size?: number }) {
  return <TicketStatusIcon status={status} size={size} uniProps={statusColors} />;
}

interface TicketViewProps {
  tickets: readonly ProjectTicket[];
  /** The project's labels, for their colours and the label groups. */
  labels: readonly ProjectLabel[];
  grouping: TicketGrouping;
  onOpen: (ticket: ProjectTicket) => void;
  /** A + in a group: a new ticket with the group's status and labels. */
  onNew: (target: TicketGroup["target"]) => void;
  onMove: (ticket: ProjectTicket, status: ProjectTicketStatus) => void;
}

/** Tickets in groups, one under the other. */
export function TicketList({
  tickets,
  labels,
  grouping,
  onOpen,
  onNew,
  onMove,
}: TicketViewProps): ReactElement {
  const hues = useLabelHues(labels);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set(["done"]));
  const toggle = useCallback((key: string) => {
    setFolded((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);
  const groups = useMemo(
    () => groupTickets(tickets, grouping, labels),
    [grouping, labels, tickets],
  );
  return (
    <ScrollView contentContainerStyle={styles.list} testID="project-ticket-list">
      {groups.map((group) => (
        <View key={group.key} testID={`project-ticket-group-${group.key}`}>
          <GroupHeader
            group={group}
            folded={folded.has(group.key)}
            onToggle={toggle}
            onNew={onNew}
          />
          {folded.has(group.key)
            ? null
            : group.tickets.map((ticket) => (
                <TicketRow
                  key={ticket.ticketId}
                  ticket={ticket}
                  hues={hues}
                  onOpen={onOpen}
                  onMove={onMove}
                />
              ))}
        </View>
      ))}
    </ScrollView>
  );
}

/** Tickets in one column per group. */
export function TicketBoard({
  tickets,
  labels,
  grouping,
  onOpen,
  onNew,
  onMove,
}: TicketViewProps): ReactElement {
  const hues = useLabelHues(labels);
  const groups = useMemo(
    () => groupTickets(tickets, grouping, labels),
    [grouping, labels, tickets],
  );
  return (
    <ScrollView horizontal contentContainerStyle={styles.columns} testID="project-ticket-board">
      {groups.map((group) => (
        <View key={group.key} style={styles.column} testID={`project-ticket-column-${group.key}`}>
          <View style={styles.columnHead}>
            <GroupTitle group={group} />
            <View style={styles.spacer} />
            <NewInGroupButton group={group} onNew={onNew} />
          </View>
          <ScrollView contentContainerStyle={styles.columnBody}>
            {group.tickets.map((ticket) => (
              <TicketCard
                key={ticket.ticketId}
                ticket={ticket}
                hues={hues}
                onOpen={onOpen}
                onMove={onMove}
              />
            ))}
          </ScrollView>
        </View>
      ))}
    </ScrollView>
  );
}

/** Each label's hue by its lower-cased name. */
function useLabelHues(labels: readonly ProjectLabel[]): ReadonlyMap<string, number> {
  return useMemo(
    () => new Map(labels.map((label) => [label.name.toLowerCase(), label.hue])),
    [labels],
  );
}

/** The colour of a label's hue, a soft tone that reads on light and dark surfaces. */
export function labelColor(hue: number | undefined): string {
  return hue === undefined ? "hsl(0, 0%, 60%)" : `hsl(${hue}, 60%, 58%)`;
}

/** A label's dot. */
function LabelDot({ hue }: { hue?: number }) {
  const dot = useMemo(() => [styles.labelDot, { backgroundColor: labelColor(hue) }], [hue]);
  return <View style={dot} />;
}

/** A label as the earlier app drew it: a rounded pill with its colour's dot, its name and "+N". */
export function LabelPill({ name, hue, more = 0 }: { name: string; hue?: number; more?: number }) {
  return (
    <View style={styles.labelPill}>
      <LabelDot hue={hue} />
      <Text style={styles.labelText} numberOfLines={1}>
        {more > 0 ? `${name} +${more}` : name}
      </Text>
    </View>
  );
}

/** A group's glyph, name and count. */
function GroupTitle({ group }: { group: TicketGroup }) {
  const { t } = useTranslation();
  let glyph: ReactElement;
  let name: string;
  if ("status" in group.kind) {
    glyph = <StatusGlyph status={group.kind.status} />;
    name = t(`projectPage.tickets.status.${group.kind.status}`);
  } else if ("label" in group.kind) {
    glyph = <LabelDot hue={group.kind.hue} />;
    name = group.kind.label;
  } else {
    glyph = <LabelDot />;
    name = t("projectPage.tickets.noLabel");
  }
  return (
    <>
      {glyph}
      <Text style={styles.groupName} numberOfLines={1}>
        {name}
      </Text>
      <Text style={styles.count}>{group.tickets.length}</Text>
    </>
  );
}

function GroupHeader({
  group,
  folded,
  onToggle,
  onNew,
}: {
  group: TicketGroup;
  folded: boolean;
  onToggle: (key: string) => void;
  onNew: (target: TicketGroup["target"]) => void;
}) {
  const handleToggle = useCallback(() => onToggle(group.key), [group.key, onToggle]);
  return (
    <View style={styles.groupHead}>
      <Pressable
        style={styles.groupToggle}
        onPress={handleToggle}
        accessibilityRole="button"
        accessibilityState={folded ? COLLAPSED : EXPANDED}
        testID={`project-ticket-group-toggle-${group.key}`}
      >
        <DensityIcon icon={folded ? ChevronRight : ChevronDown} size="xs" color="foregroundMuted" />
        <GroupTitle group={group} />
      </Pressable>
      <NewInGroupButton group={group} onNew={onNew} />
    </View>
  );
}

const COLLAPSED = { expanded: false };
const EXPANDED = { expanded: true };

function NewInGroupButton({
  group,
  onNew,
}: {
  group: TicketGroup;
  onNew: (target: TicketGroup["target"]) => void;
}) {
  const { t } = useTranslation();
  const handlePress = useCallback(() => onNew(group.target), [group.target, onNew]);
  return (
    <Pressable
      style={iconButtonStyle}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={t("projectPage.tickets.new")}
      testID={`project-ticket-new-${group.key}`}
    >
      <DensityIcon icon={Plus} size="xs" color="foregroundMuted" />
    </Pressable>
  );
}

function TicketRow({
  ticket,
  hues,
  onOpen,
  onMove,
}: {
  ticket: ProjectTicket;
  hues: ReadonlyMap<string, number>;
  onOpen: (ticket: ProjectTicket) => void;
  onMove: (ticket: ProjectTicket, status: ProjectTicketStatus) => void;
}) {
  const { i18n } = useTranslation();
  const handlePress = useCallback(() => onOpen(ticket), [onOpen, ticket]);
  return (
    <Pressable
      style={rowStyle}
      onPress={handlePress}
      accessibilityRole="button"
      testID={`project-ticket-${ticket.ticketId}`}
    >
      <StatusMenu ticket={ticket} onMove={onMove} />
      <Text
        style={[styles.rowTitle, ticket.status === "done" && styles.rowTitleDone]}
        numberOfLines={1}
      >
        {ticket.title}
      </Text>
      {ticket.labels?.length ? (
        <LabelPill
          name={ticket.labels[0]!}
          hue={hues.get(ticket.labels[0]!.toLowerCase())}
          more={ticket.labels.length - 1}
        />
      ) : null}
      <Text style={styles.rowDate}>{shortDate(ticket.createdAt, i18n.language)}</Text>
    </Pressable>
  );
}

function TicketCard({
  ticket,
  hues,
  onOpen,
  onMove,
}: {
  ticket: ProjectTicket;
  hues: ReadonlyMap<string, number>;
  onOpen: (ticket: ProjectTicket) => void;
  onMove: (ticket: ProjectTicket, status: ProjectTicketStatus) => void;
}) {
  const { i18n } = useTranslation();
  const handlePress = useCallback(() => onOpen(ticket), [onOpen, ticket]);
  return (
    <Pressable
      style={cardStyle}
      onPress={handlePress}
      accessibilityRole="button"
      testID={`project-ticket-${ticket.ticketId}`}
    >
      <View style={styles.cardHead}>
        <StatusMenu ticket={ticket} onMove={onMove} />
        <Text
          style={[styles.cardTitle, ticket.status === "done" && styles.rowTitleDone]}
          numberOfLines={2}
        >
          {ticket.title}
        </Text>
      </View>
      <View style={styles.cardFoot}>
        {(ticket.labels ?? []).map((name) => (
          <LabelPill key={name} name={name} hue={hues.get(name.toLowerCase())} />
        ))}
        <View style={styles.spacer} />
        <Text style={styles.rowDate}>{shortDate(ticket.createdAt, i18n.language)}</Text>
      </View>
    </Pressable>
  );
}

/** The status glyph as a button: a press offers the three statuses. */
function StatusMenu({
  ticket,
  onMove,
}: {
  ticket: ProjectTicket;
  onMove: (ticket: ProjectTicket, status: ProjectTicketStatus) => void;
}) {
  const { t } = useTranslation();
  return (
    <DropdownMenu compactMode="sheet">
      <DropdownMenuTrigger
        style={iconButtonStyle}
        accessibilityLabel={t("projectPage.tickets.statusLabel")}
        testID={`project-ticket-status-${ticket.ticketId}`}
      >
        <StatusGlyph status={ticket.status} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        width={180}
        sheetTitle={t("projectPage.tickets.statusLabel")}
      >
        {TICKET_STATUS_ORDER.map((status) => (
          <StatusMenuItem key={status} ticket={ticket} status={status} onMove={onMove} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StatusMenuItem({
  ticket,
  status,
  onMove,
}: {
  ticket: ProjectTicket;
  status: ProjectTicketStatus;
  onMove: (ticket: ProjectTicket, status: ProjectTicketStatus) => void;
}) {
  const { t } = useTranslation();
  const handleSelect = useCallback(() => onMove(ticket, status), [onMove, status, ticket]);
  return (
    <DropdownMenuItem
      leading={STATUS_GLYPHS[status]}
      selected={ticket.status === status}
      onSelect={handleSelect}
    >
      {t(`projectPage.tickets.status.${status}`)}
    </DropdownMenuItem>
  );
}

const STATUS_GLYPHS: Record<ProjectTicketStatus, ReactElement> = {
  todo: <StatusGlyph status="todo" />,
  in_progress: <StatusGlyph status="in_progress" />,
  done: <StatusGlyph status="done" />,
};

function iconButtonStyle({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.iconButton, hovered && styles.hovered];
}

function rowStyle({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.row, hovered && styles.hovered];
}

function cardStyle({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.card, hovered && styles.cardHovered];
}

const styles = StyleSheet.create((theme) => ({
  list: {
    paddingBottom: theme.spacing[6],
  },
  groupHead: {
    height: 36,
    flexDirection: "row",
    alignItems: "center",
    paddingRight: theme.spacing[2],
    marginTop: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.md,
  },
  groupToggle: {
    flex: 1,
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingLeft: theme.spacing[2],
  },
  groupName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  count: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  spacer: {
    flex: 1,
  },
  row: {
    height: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingLeft: theme.spacing[6],
    paddingRight: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  hovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  rowTitle: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  rowTitleDone: {
    color: theme.colors.foregroundMuted,
  },
  rowDate: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  iconButton: {
    width: 24,
    height: 24,
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  columns: {
    gap: theme.spacing[3],
    alignItems: "stretch",
    flexGrow: 1,
  },
  column: {
    width: 300,
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[2],
    gap: theme.spacing[2],
  },
  columnHead: {
    height: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingLeft: theme.spacing[1],
  },
  columnBody: {
    gap: theme.spacing[2],
  },
  card: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing[2],
    gap: theme.spacing[2],
  },
  cardHovered: {
    borderColor: theme.colors.borderAccent,
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[1],
  },
  cardFoot: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  labelPill: {
    height: 22,
    maxWidth: 180,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 11,
  },
  labelDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  labelText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  cardTitle: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    paddingTop: 3,
  },
}));
