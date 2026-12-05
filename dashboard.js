(() => {
  "use strict";
  for (const shortcut of document.querySelectorAll("[data-dashboard-view]")) {
    shortcut.addEventListener("click", () => {
      const destination = shortcut.dataset.dashboardView;
      const tabName = destination === "props" ? "slip" : destination;
      const tab = document.querySelector('#nav [data-tab="' + tabName + '"]');
      if (!tab) return;
      tab.click();
      if (destination === "props") {
        const details = document.getElementById("connected-props");
        details.open = true;
        details.querySelector("summary").focus();
      } else {
        tab.focus();
      }
      document.getElementById("nav").scrollIntoView({block:"start"});
    });
  }
})();
