const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const FFmpegHandler = require('./src/ffmpeg/ffmpeg-handler');

let mainWindow;
let ffmpegHandler;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 1200,
        minHeight: 700,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            enableRemoteModule: true
        },
        icon: path.join(__dirname, 'assets/icons/icon.png'),
        titleBarStyle: 'default',
        show: false
    });

    mainWindow.loadFile('src/renderer/index.html');

    // Initialize FFmpeg handler
    ffmpegHandler = new FFmpegHandler();

    // Show window when ready
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        if (process.argv.includes('--dev')) {
            mainWindow.webContents.openDevTools();
        }
    });

    // Create application menu
    createMenu();
}

function createMenu() {
    const template = [
        {
            label: 'File',
            submenu: [
                {
                    label: 'Open Video',
                    accelerator: 'CmdOrCtrl+O',
                    click: () => {
                        openVideoFile();
                    }
                },
                {
                    label: 'Import Media',
                    accelerator: 'CmdOrCtrl+I',
                    click: () => {
                        importMedia();
                    }
                },
                { type: 'separator' },
                {
                    label: 'Export Video',
                    accelerator: 'CmdOrCtrl+E',
                    click: () => {
                        mainWindow.webContents.send('export-video');
                    }
                },
                { type: 'separator' },
                {
                    label: 'Exit',
                    accelerator: process.platform === 'darwin' ? 'Cmd+Q' : 'Ctrl+Q',
                    click: () => {
                        app.quit();
                    }
                }
            ]
        },
        {
            label: 'Edit',
            submenu: [
                { label: 'Undo', accelerator: 'CmdOrCtrl+Z', role: 'undo' },
                { label: 'Redo', accelerator: 'Shift+CmdOrCtrl+Z', role: 'redo' },
                { type: 'separator' },
                { label: 'Cut', accelerator: 'CmdOrCtrl+X', role: 'cut' },
                { label: 'Copy', accelerator: 'CmdOrCtrl+C', role: 'copy' },
                { label: 'Paste', accelerator: 'CmdOrCtrl+V', role: 'paste' }
            ]
        },
        {
            label: 'View',
            submenu: [
                { label: 'Reload', accelerator: 'CmdOrCtrl+R', role: 'reload' },
                { label: 'Force Reload', accelerator: 'CmdOrCtrl+Shift+R', role: 'forceReload' },
                { label: 'Toggle Developer Tools', accelerator: 'F12', role: 'toggleDevTools' },
                { type: 'separator' },
                { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', role: 'resetZoom' },
                { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', role: 'zoomIn' },
                { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
                { type: 'separator' },
                { label: 'Toggle Fullscreen', accelerator: 'F11', role: 'togglefullscreen' }
            ]
        }
    ];

    const menu = Menu.buildFromTemplate(template);
    Menu.setApplicationMenu(menu);
}

async function openVideoFile() {
    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile'],
        filters: [
            { name: 'Video Files', extensions: ['mp4', 'avi', 'mov', 'wmv', 'flv', 'webm', 'mkv'] },
            { name: 'All Files', extensions: ['*'] }
        ]
    });

    if (!result.canceled && result.filePaths.length > 0) {
        const filePath = result.filePaths[0];
        mainWindow.webContents.send('video-file-selected', filePath);
    }
}

async function importMedia() {
    console.log('Import Media function called');
    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile', 'multiSelections'],
        filters: [
            { name: 'Media Files', extensions: ['mp4', 'avi', 'mov', 'wmv', 'flv', 'webm', 'mkv', 'mp3', 'wav', 'aac', 'ogg'] },
            { name: 'Video Files', extensions: ['mp4', 'avi', 'mov', 'wmv', 'flv', 'webm', 'mkv'] },
            { name: 'Audio Files', extensions: ['mp3', 'wav', 'aac', 'ogg', 'flac'] },
            { name: 'All Files', extensions: ['*'] }
        ]
    });

    if (!result.canceled && result.filePaths.length > 0) {
        console.log('Files selected:', result.filePaths);
        mainWindow.webContents.send('media-files-imported', result.filePaths);
        return result.filePaths;
    } else {
        console.log('File selection canceled or no files selected.');
        return [];
    }
}

// IPC handlers
ipcMain.handle('get-video-info', async (event, filePath) => {
    try {
        return await ffmpegHandler.getVideoInfo(filePath);
    } catch (error) {
        console.error('Error getting video info:', error);
        return null;
    }
});

ipcMain.handle('trim-video', async (event, inputPath, outputPath, startTime, endTime) => {
    try {
        return await ffmpegHandler.trimVideo(inputPath, outputPath, startTime, endTime);
    } catch (error) {
        console.error('Error trimming video:', error);
        throw error;
    }
});

ipcMain.handle('split-video', async (event, inputPath, outputDir, splitTime) => {
    try {
        return await ffmpegHandler.splitVideo(inputPath, outputDir, splitTime);
    } catch (error) {
        console.error('Error splitting video:', error);
        throw error;
    }
});

ipcMain.handle('merge-videos', async (event, inputPaths, outputPath) => {
    try {
        return await ffmpegHandler.mergeVideos(inputPaths, outputPath);
    } catch (error) {
        console.error('Error merging videos:', error);
        throw error;
    }
});

ipcMain.handle('extract-audio', async (event, inputPath, outputPath) => {
    try {
        return await ffmpegHandler.extractAudio(inputPath, outputPath);
    } catch (error) {
        console.error('Error extracting audio:', error);
        throw error;
    }
});

ipcMain.handle('import-media-files', async () => {
    // This handler will trigger the file dialog in the main process
    // The results are then sent back to the renderer via 'media-files-imported' event
    return await importMedia();
});

ipcMain.handle('choose-export-location', async () => {
    const result = await dialog.showSaveDialog(mainWindow, {
        filters: [
            { name: 'MP4 Video', extensions: ['mp4'] },
            { name: 'AVI Video', extensions: ['avi'] },
            { name: 'MOV Video', extensions: ['mov'] }
        ],
        defaultPath: 'edited-video.mp4'
    });

    return result.canceled ? null : result.filePath;
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});