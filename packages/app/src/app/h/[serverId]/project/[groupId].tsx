import { useLocalSearchParams } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { ProjectGroupScreen } from "@/screens/project-group-screen";

function routeParam(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

/** The page of one of the user's projects: its tickets and its repositories. */
export default function ProjectGroupRoute() {
  const params = useLocalSearchParams<{
    serverId?: string | string[];
    groupId?: string | string[];
  }>();
  return (
    <HostRouteBootstrapBoundary>
      <ProjectGroupScreen
        serverId={routeParam(params.serverId)}
        groupId={routeParam(params.groupId)}
      />
    </HostRouteBootstrapBoundary>
  );
}
