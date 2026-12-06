import { useAgent, persist } from './agent-store';
import { useUi } from './ui-store';
import { useCommandOutput } from './command-output';

/** Route streamed turn events and agent proposals from main into the store. */
export function subscribeAgentEvents(): () => void {
  return window.daybreak.onEvent((e) => {
    if (e.type === 'agent.stream') useAgent.getState().onStream(e.turnId, e.event);
    else if (e.type === 'agent.presentation') {
      useAgent.getState().onPresentation(e.turnId, e.card);
      persist();
    } else if (e.type === 'agent.proposal') useAgent.getState().onProposal(e.proposal);
    else if (e.type === 'agent.memoryProposal') useAgent.getState().onMemoryProposal(e.proposal);
    else if (e.type === 'agent.planProposal') {
      useAgent.getState().onPlanProposal(e.turnId, e.plan);
      persist();
    } else if (e.type === 'agent.question') useAgent.getState().onQuestion(e.request);
    else if (e.type === 'agent.answered') useAgent.getState().onAnswer(e.response);
    else if (e.type === 'agent.command') {
      useAgent.getState().onCommand(e.run);
      persist();
    } else if (e.type === 'commands.output') useCommandOutput.getState().append(e.runId, e.chunk);
    else if (e.type === 'agent.finished') {
      useAgent.setState((s) => {
        if (!s.messages.some((m) => m.id === e.turnId)) return s;
        return {
          pending: false,
          sessions: { ...s.sessions, [s.engine]: e.sessionId },
          messages: s.messages.map((m) =>
            m.id !== e.turnId
              ? m
              : {
                  ...m,
                  pending: false,
                  parts: e.error
                    ? [
                        ...m.parts.filter((p) => p.kind !== 'error'),
                        { kind: 'error' as const, text: e.error },
                      ]
                    : m.parts.some((p) => p.kind === 'text')
                      ? m.parts
                      : [...m.parts, { kind: 'text' as const, text: e.text }],
                },
          ),
        };
      });
      persist();
    } else if (e.type === 'ui.navigate') {
      const ui = useUi.getState();
      if (e.view === 'app' && e.appId) ui.openApp(e.appId, e.tab);
      else if (e.view === 'plans') {
        if (e.planId) ui.openPlan(e.planId);
        else ui.openPlans();
      } else if (e.view === 'crashes') ui.openCrashes(e.appId ?? null);
      else if (e.view === 'settings') ui.openSettings();
      else if (e.view === 'recap') {
        ui.go('brief');
        ui.openRecap();
      } else if (e.view !== 'app') ui.go(e.view);
    }
  });
}

/** Open the agent panel and send a prompt from anywhere in the app. */
export function askAgent(
  text: string,
  context: { view: string; appName: string | null; appId?: string | null; tab?: string },
) {
  const a = useAgent.getState();
  if (!a.open) a.toggle();
  void a.send(text, context);
}
