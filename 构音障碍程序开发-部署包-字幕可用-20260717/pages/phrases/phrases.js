const phraseStore = require('../../utils/phrase-store');

Page({
  data: {
    phrases: [],
    visiblePhrases: [],
    query: '',
    newText: '',
    categories: ['生理需求', '照护协助', '疼痛不适', '社交寒暄', '家居日常', '情绪表达', '紧急求助', '自定义'],
    categoryIndex: 0,
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const phrases = phraseStore.getAllPhrases();
    const query = String(this.data.query || '').trim();
    const visiblePhrases = query ? phrases.filter((item) => item.text.indexOf(query) >= 0) : phrases;
    this.setData({ phrases, visiblePhrases });
  },

  onSearch(e) {
    this.setData({ query: e.detail.value }, () => this.refresh());
  },

  onNewText(e) {
    this.setData({ newText: e.detail.value });
  },

  onCategoryChange(e) {
    this.setData({ categoryIndex: Number(e.detail.value) });
  },

  addNewPhrase() {
    const result = phraseStore.addPhrase(this.data.newText, this.data.categories[this.data.categoryIndex]);
    if (result.error) {
      wx.showToast({ title: result.error, icon: 'none' });
      return;
    }
    this.setData({ newText: '' });
    this.refresh();
    wx.showToast({ title: '已保存', icon: 'success' });
  },

  demoPhrase(e) {
    const text = e.currentTarget.dataset.text || '';
    wx.navigateTo({ url: `/pages/speech/speech?demoText=${encodeURIComponent(text)}` });
  },

  deletePhrase(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除自定义短语',
      content: '删除后不会影响系统默认短语。',
      confirmText: '删除',
      confirmColor: '#dc2626',
      success: (result) => {
        if (!result.confirm) return;
        phraseStore.removePhrase(id);
        this.refresh();
      },
    });
  },
});
