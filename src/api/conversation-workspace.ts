import i18n from "#/i18n";
import { I18nKey } from "#/i18n/declaration";
import { ServerClient } from "@openhands/typescript-client/clients";
import {
  getAgentServerClientOptions,
  type AgentServerClientOverrides,
} from "./agent-server-client-options";
import {
  getCachedAgentServerInfo,
  type AgentServerInfo,
} from "./agent-server-compatibility";
import {
  buildConversationWorkingDirForBackend,
  getWorkspaceRootForBackend,
  hasExplicitWorkingDir,
} from "./agent-server-config";
import { resolveAbsoluteAgentServerPath } from "./agent-server-home";

const ISOLATED_WORKSPACE_DIR = "/workspace";

/** A Docker-only server: a server that also offers `local` is not isolated. */
export function usesIsolatedWorkspace(
  info: AgentServerInfo | null | undefined,
): boolean {
  return (
    info?.conversation_runtime === "docker" &&
    !info.available_conversation_runtimes?.includes("local")
  );
}

/** Whether a start request may pick `conversation_runtime: "docker"`. */
export function supportsDockerConversations(
  info: AgentServerInfo | null | undefined,
): boolean {
  return !!info?.available_conversation_runtimes?.includes("docker");
}

export async function getConversationServerInfo(
  overrides: AgentServerClientOverrides = {},
): Promise<AgentServerInfo | null> {
  const options = getAgentServerClientOptions(overrides);
  const cached = getCachedAgentServerInfo({ host: options.host });
  if (cached) return cached;
  try {
    return await new ServerClient(options).getServerInfo();
  } catch {
    // An unreachable or non-responding agent-server is not fatal: callers
    // fall back to host-workspace behavior, matching how the rest of the
    // app treats an unavailable `server_info` (see
    // `fetchBackendServerInfo`). Only a *successful* probe that reports
    // `conversation_runtime: "docker"` may isolate the workspace.
    return null;
  }
}

export async function resolveNewConversationWorkspace(options: {
  conversationId: string;
  workingDir?: string;
  selectedRepository?: string | null;
  parentConversationId?: string;
  inContainer?: boolean;
  /**
   * Whether the caller requires an explicit, user-chosen working directory.
   *
   * New-conversation entry points set this so a start never falls through to
   * the managed `<base>/<hex>` default (see `buildConversationWorkingDirForBackend`),
   * which is how an empty `.../workspaces/<hex>` folder used to appear on disk
   * when the user had not picked a real folder. Internal flows (child
   * conversations, automation setup, onboarding) leave it unset and keep the
   * managed default.
   *
   * Ignored for isolated (Docker-only) servers, whose workspace is the
   * server-managed `/workspace`, and for in-container conversations.
   */
  requireWorkspace?: boolean;
}) {
  const clientOptions = getAgentServerClientOptions();
  const info = await getConversationServerInfo(clientOptions);
  if (usesIsolatedWorkspace(info)) {
    if (
      options.selectedRepository ||
      (options.workingDir !== undefined &&
        !(
          options.parentConversationId &&
          options.workingDir === ISOLATED_WORKSPACE_DIR
        ))
    ) {
      throw new Error(i18n.t(I18nKey.HOME$ISOLATED_WORKSPACE_NOTICE));
    }
    return {
      workingDir: ISOLATED_WORKSPACE_DIR,
      hooksProjectDir: null,
      isolated: true,
      runtimeSelectable: false,
    };
  }
  // Cut the silent `<base>/<hex>` fallback for the flows that demand a real
  // folder: an unset/blank dir with no parent to inherit from must fail loudly
  // instead of silently creating the managed default. A container carries its
  // own workspace, so it is exempt from the requirement.
  if (
    options.requireWorkspace &&
    !hasExplicitWorkingDir(options.workingDir) &&
    !options.parentConversationId &&
    !options.inContainer
  ) {
    throw new Error(i18n.t(I18nKey.HOME$WORKSPACE_REQUIRED));
  }
  // @spec WUP-001 — Resolve relative local defaults against the backend home.
  const base =
    options.workingDir ??
    buildConversationWorkingDirForBackend(
      options.conversationId,
      clientOptions.host,
    );
  const workingDir = await resolveAbsoluteAgentServerPath(base);
  // A container does not see host paths, so host hooks do not apply.
  const hooksProjectDir = options.inContainer
    ? null
    : await resolveHooksProjectDir(options.workingDir, clientOptions.host);
  return {
    workingDir,
    hooksProjectDir,
    isolated: false,
    runtimeSelectable: supportsDockerConversations(info),
  };
}

/**
 * Workspace root whose `.openhands/hooks.json` a host-workspace conversation
 * loads: the folder the user attached, else the backend's workspace root,
 * never the per-conversation working dir or worktree (#16907).
 */
function resolveHooksProjectDir(
  selectedWorkspace: string | null | undefined,
  host: string,
): Promise<string> {
  return resolveAbsoluteAgentServerPath(
    selectedWorkspace || getWorkspaceRootForBackend(host),
  );
}

/**
 * The hooks project dir of an existing conversation, resolved as
 * `resolveNewConversationWorkspace()` resolved it at start from the workspace
 * the user attached. `null` on an isolated (Docker) backend or for a
 * conversation in its own container, which never load host hooks.
 */
export async function resolveConversationHooksProjectDir(
  selectedWorkspace: string | null | undefined,
  inContainer = false,
): Promise<string | null> {
  if (inContainer) return null;
  const clientOptions = getAgentServerClientOptions();
  const info = await getConversationServerInfo(clientOptions);
  if (usesIsolatedWorkspace(info)) return null;
  return resolveHooksProjectDir(selectedWorkspace, clientOptions.host);
}
