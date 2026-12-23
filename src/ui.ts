import './app/spectrum.ts';
import { SliccAgents } from './app/agents.ts';
import { SliccApp } from './app/app.ts';
import { approvalKinds, SliccApprovals } from './app/approvals.ts';
import { SliccApprovalsPanel } from './app/approvals-panel.ts';
import { SliccBrowser } from './app/browser.ts';
import { SliccChanges, SliccDiffPanel } from './app/changes.ts';
import { SliccChat } from './app/chat.ts';
import { SliccComposer } from './app/composer.ts';
import { SliccConfirm, SliccPrompt } from './app/confirm.ts';
import { SliccDip } from './app/dip.ts';
import { SliccDipToolbar } from './app/dip-toolbar.ts';
import { SliccFiles, SliccFileView } from './app/files.ts';
import { SliccFollow } from './app/follow.ts';
import { SliccFreezer } from './app/freezer.ts';
import { SliccFreezerImport } from './app/freezer-import.ts';
import { SliccGuestFile } from './app/guest-file.ts';
import { SliccGuestFiles } from './app/guest-files.ts';
import { SliccGuestShare } from './app/guest-share.ts';
import { SliccGuestInvite } from './app/guests.ts';
import { SliccLinkCard } from './app/link-card.ts';
import { SliccLive } from './app/live.ts';
import { SliccLucide } from './app/lucide.ts';
import { SliccMemory } from './app/memory.ts';
import { SliccMonitor } from './app/monitor.ts';
import { SliccNetwork } from './app/network.ts';
import { SliccNotices } from './app/notices.ts';
import { SliccSecrets } from './app/secrets.ts';
import { SliccSettings } from './app/settings.ts';
import { SliccSprinkle } from './app/sprinkle.ts';
import { SliccStatusLabel } from './app/status-label.ts';
import { SliccStepLabel } from './app/step-label.ts';
import { SliccSupport } from './app/support.ts';
import { SliccTerminalPanel } from './app/terminals.ts';
import { SliccTray } from './app/tray.ts';
import { SliccUpdates } from './app/updates.ts';
import { SliccValueRequest } from './app/value-request.ts';
import { SliccVaultButton, SliccVaultValue } from './app/vault.ts';
import { defineCodeViews, SliccCodeView, SliccDiffView } from './components/code-view.ts';
import { defineDock, SliccDock } from './components/dock.ts';
import { defineFileTree, SliccFileTree } from './components/file-tree.ts';
import { define as defineTerminal } from './slicc-terminal.ts';

export type { Color } from './app/base.ts';
export { resolveColor } from './app/base.ts';
export type { ConfirmOptions, ConfirmVariant, PromptOptions } from './app/confirm.ts';
export { confirm, prompt } from './app/confirm.ts';
export type { ImportOutcome, ImportStage } from './app/freezer-import.ts';
export type {
  PanelCaller,
  PanelInfo,
  PanelKind,
  PanelOpenOptions,
  PanelOutput,
  PanelPlace,
  PanelResult,
  PanelsHost,
} from './app/panel-command.ts';
export { Panels, panelCommand } from './app/panel-command.ts';
export type { Placement, Surface } from './app/panels.ts';
export { surfaces } from './app/panels.ts';
export type { CodeColor, DiffStyle } from './components/code-view.ts';
export type { PanelFactory, PanelParams } from './components/dock.ts';
export type { GitStatusEntry } from './components/file-tree.ts';
export type { Listener, Subscribable } from './model/emitter.ts';
export { Emitter } from './model/emitter.ts';
export type * from './model/types.ts';
export { isVaultFailure } from './model/values.ts';

export const valueEntry = true;
export {
  approvalKinds,
  SliccAgents,
  SliccApp,
  SliccApprovals,
  SliccApprovalsPanel,
  SliccBrowser,
  SliccChanges,
  SliccChat,
  SliccCodeView,
  SliccComposer,
  SliccConfirm,
  SliccDiffPanel,
  SliccDiffView,
  SliccDock,
  SliccFiles,
  SliccFileTree,
  SliccFileView,
  SliccFollow,
  SliccFreezerImport,
  SliccGuestFile,
  SliccGuestFiles,
  SliccGuestInvite,
  SliccGuestShare,
  SliccLive,
  SliccNetwork,
  SliccNotices,
  SliccPrompt,
  SliccSecrets,
  SliccSupport,
  SliccUpdates,
  SliccValueRequest,
  SliccVaultButton,
  SliccVaultValue,
};

const elements: Record<string, CustomElementConstructor> = {
  'slicc-agents': SliccAgents,
  'slicc-chat': SliccChat,
  'slicc-status-label': SliccStatusLabel,
  'slicc-step-label': SliccStepLabel,
  'slicc-composer': SliccComposer,
  'slicc-files': SliccFiles,
  'slicc-file-view': SliccFileView,
  'slicc-changes': SliccChanges,
  'slicc-diff-panel': SliccDiffPanel,
  'slicc-terminal-panel': SliccTerminalPanel,
  'slicc-browser': SliccBrowser,
  'slicc-settings': SliccSettings,
  'slicc-memory': SliccMemory,
  'slicc-monitor': SliccMonitor,
  'slicc-freezer': SliccFreezer,
  'slicc-freezer-import': SliccFreezerImport,
  'slicc-sprinkle': SliccSprinkle,
  'slicc-dip': SliccDip,
  'slicc-dip-toolbar': SliccDipToolbar,
  'slicc-lucide': SliccLucide,
  'slicc-tray': SliccTray,
  'slicc-live': SliccLive,
  'slicc-follow': SliccFollow,
  'slicc-updates': SliccUpdates,
  'slicc-network': SliccNetwork,
  'slicc-notices': SliccNotices,
  'slicc-approvals': SliccApprovals,
  'slicc-approvals-panel': SliccApprovalsPanel,
  'slicc-support': SliccSupport,
  'slicc-secrets': SliccSecrets,
  'slicc-vault-button': SliccVaultButton,
  'slicc-vault-value': SliccVaultValue,
  'slicc-value-request': SliccValueRequest,
  'slicc-confirm': SliccConfirm,
  'slicc-prompt': SliccPrompt,
  'slicc-guest-file': SliccGuestFile,
  'slicc-guest-files': SliccGuestFiles,
  'slicc-guest-invite': SliccGuestInvite,
  'slicc-guest-share': SliccGuestShare,
  'slicc-link-card': SliccLinkCard,
  'slicc-app': SliccApp,
};

export function define(): void {
  defineDock();
  defineFileTree();
  defineCodeViews();
  defineTerminal();
  for (const [name, element] of Object.entries(elements)) {
    if (!customElements.get(name)) customElements.define(name, element);
  }
}

define();
