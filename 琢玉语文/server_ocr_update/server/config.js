module.exports = {
    host: '0.0.0.0',
    port: 3000,
    dataFile: './data/backup.json',
    autoSaveInterval: 60000,
    maxDataSize: 100 * 1024 * 1024,
    // 豆包视觉 OCR 配置
    doubao: {
        apiKey: 'REDACTED_API_KEY',
        apiUrl: 'https://ark.cn-beijing.volces.com/api/v3/responses',
        model: 'doubao-seed-2-1-pro-260628'
    }
};
