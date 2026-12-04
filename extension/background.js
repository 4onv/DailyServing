// Handling the action explicitly also grants activeTab on the invoked page.
// Opening an already-visible panel keeps the student's current import step open.
chrome.action.onClicked.addListener(tab => {
  chrome.sidePanel.open({windowId:tab.windowId}).catch(console.error);
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:false}).catch(console.error);
});
