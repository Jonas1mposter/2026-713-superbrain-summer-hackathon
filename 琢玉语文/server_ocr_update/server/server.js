const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const syncRoutes = require('./routes/sync');
const ocrRoutes = require('./routes/ocr');

const app = express();

app.use(cors());
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '50mb' }));

const dataDir = path.dirname(config.dataFile);
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

if (!fs.existsSync(config.dataFile)) {
    fs.writeFileSync(config.dataFile, JSON.stringify({
        version: '1.0',
        lastUpdated: new Date().toISOString(),
        data: {}
    }, null, 2));
}

app.use('/api/sync', syncRoutes);
app.use('/api/ocr', ocrRoutes);

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        dataFileSize: fs.statSync(config.dataFile).size
    });
});

function getLocalIP() {
    const os = require('os');
    const interfaces = os.networkInterfaces();
    for (const name in interfaces) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return 'localhost';
}

app.listen(config.port, config.host || '0.0.0.0', () => {
    const localIP = getLocalIP();
    console.log(`📚 语文学测通数据服务器已启动`);
    console.log(`📍 本机地址: http://localhost:${config.port}`);
    console.log(`🌐 局域网地址: http://${localIP}:${config.port}`);
    console.log(`📁 数据文件: ${config.dataFile}`);
    console.log(`🔍 OCR服务: 豆包视觉模型 (${config.doubao.model})`);
    console.log(`💡 按 Ctrl+C 停止服务器`);
});
