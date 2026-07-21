const express = require('express');
const fs = require('fs');
const path = require('path');
const config = require('../config');
const router = express.Router();

function readDataFile() {
    const raw = fs.readFileSync(config.dataFile, 'utf8');
    return JSON.parse(raw);
}

function writeDataFile(data) {
    fs.writeFileSync(config.dataFile, JSON.stringify(data, null, 2));
}

function deepMerge(target, source) {
    const result = { ...target };
    for (const key in source) {
        if (source.hasOwnProperty(key)) {
            if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
                result[key] = deepMerge(result[key] || {}, source[key]);
            } else {
                result[key] = source[key];
            }
        }
    }
    return result;
}

// 1. 上传数据
router.post('/upload', (req, res) => {
    try {
        const { clientId, data, timestamp } = req.body;
        if (!data || typeof data !== 'object') {
            return res.status(400).json({ success: false, message: '数据格式错误' });
        }
        const fileData = readDataFile();
        if (!fileData.data[clientId]) {
            fileData.data[clientId] = {};
        }
        fileData.data[clientId] = deepMerge(fileData.data[clientId], data);
        fileData.lastUpdated = new Date().toISOString();
        writeDataFile(fileData);
        res.json({ success: true, message: '数据上传成功', timestamp: fileData.lastUpdated });
    } catch (error) {
        res.status(500).json({ success: false, message: '服务器内部错误: ' + error.message });
    }
});

// 2. 下载数据
router.get('/download/:clientId?', (req, res) => {
    try {
        const clientId = req.params.clientId || 'default';
        const fileData = readDataFile();
        if (clientId && fileData.data[clientId]) {
            return res.json({
                success: true,
                clientId: clientId,
                data: fileData.data[clientId],
                lastUpdated: fileData.lastUpdated,
                serverVersion: fileData.version
            });
        }
        res.json({
            success: true,
            data: fileData.data,
            lastUpdated: fileData.lastUpdated,
            serverVersion: fileData.version
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// 3. 获取版本信息
router.get('/version/:clientId?', (req, res) => {
    try {
        const clientId = req.params.clientId || 'default';
        const fileData = readDataFile();
        res.json({
            success: true,
            clientId: clientId,
            lastUpdated: fileData.lastUpdated,
            version: fileData.version,
            hasData: !!(fileData.data[clientId])
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// 4. 删除客户端数据
router.delete('/client/:clientId', (req, res) => {
    try {
        const clientId = req.params.clientId;
        const fileData = readDataFile();
        if (fileData.data[clientId]) {
            delete fileData.data[clientId];
            fileData.lastUpdated = new Date().toISOString();
            writeDataFile(fileData);
        }
        res.json({ success: true, message: '客户端数据已删除' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// 5. 获取所有客户端列表
router.get('/clients', (req, res) => {
    try {
        const fileData = readDataFile();
        const clients = Object.keys(fileData.data).map(clientId => ({
            clientId: clientId,
            dataSize: JSON.stringify(fileData.data[clientId]).length,
            lastUpdated: fileData.lastUpdated
        }));
        res.json({ success: true, clients: clients, totalClients: clients.length });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
