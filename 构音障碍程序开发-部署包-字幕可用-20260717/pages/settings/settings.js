const settingsStore = require('../../utils/settings-store');

Page({
  data: {
    settings: settingsStore.getSettings(),
  },

  setFontSize(e) {
    this.update({ fontSize: e.currentTarget.dataset.value });
  },

  setCaptionMode(e) {
    this.update({ captionMode: e.currentTarget.dataset.value });
  },

  toggleContrast(e) {
    this.update({ highContrast: Boolean(e.detail.value) });
  },

  toggleDemo(e) {
    this.update({ demoMode: Boolean(e.detail.value) });
  },

  update(changes) {
    const settings = { ...this.data.settings, ...changes };
    settingsStore.saveSettings(settings);
    this.setData({ settings });
  },
});
