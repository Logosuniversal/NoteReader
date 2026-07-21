// v0.2.x enabled Chrome's built-in action-to-side-panel behavior. That setting
// persists across extension upgrades. The popup now owns the action click.
function disableLegacyActionBehavior() {
  if (!chrome.sidePanel?.setPanelBehavior) return;
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);
}

chrome.runtime.onInstalled.addListener(disableLegacyActionBehavior);
chrome.runtime.onStartup.addListener(disableLegacyActionBehavior);
disableLegacyActionBehavior();
