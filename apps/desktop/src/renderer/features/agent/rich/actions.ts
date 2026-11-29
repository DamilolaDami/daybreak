import type { App, ChatAction, ChatCard, ChatPart } from '@daybreak/contracts';
import { askAgent, useAgent } from '../../../lib/agent-store';
import { useUi } from '../../../lib/ui-store';
import { embeddedChatCards } from './card-fences';

/** A fixed UI action registry. There is no arbitrary IPC, URL, approval or apply action. */
export function runChatAction(action: ChatAction, apps: App[]): string | null {
  const ui = useUi.getState();
  if (action.kind === 'open_app') {
    if (!apps.some((app) => app.id === action.appId)) return 'This app is no longer available.';
    ui.openApp(action.appId, action.tab);
  } else if (action.kind === 'open_plan') ui.openPlan(action.planId);
  else if (action.kind === 'open_settings') ui.openSettings(action.section);
  else if (action.kind === 'navigate') ui.go(action.view);
  else {
    if (useAgent.getState().pending) return 'Wait for the current agent turn to finish.';
    const id = action.appId ?? (ui.view === 'app' ? ui.selectedAppId : null);
    const app = apps.find((candidate) => candidate.id === id);
    if (id && !app) return 'This app is no longer available.';
    askAgent(action.prompt, {
      view: app ? 'App' : ui.view,
      appName: app?.name ?? null,
      appId: app?.id ?? null,
      ...(app ? { tab: ui.appTab } : {}),
    });
  }
  return null;
}
export function messageCards(parts: ChatPart[]): ChatCard[] {
  return parts.flatMap((part) =>
    part.kind === 'presentation'
      ? [part.card]
      : part.kind === 'text'
        ? embeddedChatCards(part.text)
        : [],
  );
}
export function chatActionCommands(
  messages: { id: string; role: string; parts: ChatPart[] }[],
  apps: App[],
  busy: boolean,
) {
  return messages
    .filter((message) => message.role === 'assistant')
    .flatMap((message) =>
      messageCards(message.parts).flatMap((card) =>
        card.actions
          .filter((action) => !(busy && action.kind === 'ask_agent'))
          .map((action, index) => ({
            id: `chat:${message.id}:${card.id}:${index}`,
            label: action.label,
            hint: card.title,
            run: () => {
              const error = runChatAction(action, apps);
              if (error) useUi.getState().openSettings('apps');
            },
          })),
      ),
    );
}
