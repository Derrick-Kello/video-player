// src/renderer/renderer.js - Premiere Pro Style

const { ipcRenderer } = require('electron');
const path = require('path');
const fs = require('fs');

class PremiereStyleEditor {
    constructor() {
        this.currentVideo = null;
        this.videoInfo = null;
        this.mediaLibrary = [];
        this.selectedClip = null;
        this.isPlaying = false;
        this.currentTime = 0;
        this.duration = 0;
        this.zoomLevel = 100;
        this.timeline = null;
        this.pixelsPerSecond = 10;
        this.tracks = {
            V1: document.getElementById('track-v1'),
            V2: document.getElementById('track-v2'),
            A1: document.getElementById('track-a1'),
            A2: document.getElementById('track-a2')
        };

        this.initializeElements();
        this.bindEvents();
        this.setupDragDrop();
        this.initializeTimeline();
    }

    initializeElements() {
        // Video elements
        this.programMonitor = document.getElementById('program-monitor');
        this.dropOverlay = document.getElementById('drop-overlay');

        // Control elements
        this.playPauseBtn = document.getElementById('play-pause');
        this.currentTimeInput = document.getElementById('current-time');

        // Import/Export buttons
        this.importBtn = document.getElementById('import-media');
        this.importEmptyBtn = document.getElementById('import-empty');
        this.exportBtn = document.getElementById('export-media');
        this.exportSequenceBtn = document.getElementById('export-sequence');

        // Panel elements
        this.mediaLibraryEl = document.getElementById('media-library');
        this.propertiesContent = document.getElementById('properties-content');

        // Property elements
        this.clipInInput = document.getElementById('clip-in');
        this.clipOutInput = document.getElementById('clip-out');
        this.clipNameSpan = document.getElementById('clip-name');
        this.clipDurationSpan = document.getElementById('clip-duration');

        // Status elements
        this.statusMessage = document.getElementById('status-message');
        this.progressArea = document.getElementById('progress-area');
        this.progressFill = document.getElementById('progress-fill');
        this.progressText = document.getElementById('progress-text');
        this.loadingModal = document.getElementById('loading-modal');
        this.loadingTitle = document.getElementById('loading-title');
        this.loadingProgressFill = document.getElementById('loading-progress-fill');
        this.loadingProgressText = document.getElementById('loading-progress-text');
    }

    bindEvents() {
        // Video events
        this.programMonitor.addEventListener('loadedmetadata', () => this.onVideoLoaded());
        this.programMonitor.addEventListener('timeupdate', () => this.onTimeUpdate());
        this.programMonitor.addEventListener('ended', () => this.onVideoEnded());

        // Control events
        this.playPauseBtn.addEventListener('click', () => this.togglePlayPause());

        // Import/Export events
        this.importBtn.addEventListener('click', () => this.importMedia());
        this.importEmptyBtn.addEventListener('click', () => this.importMedia());
        this.exportBtn.addEventListener('click', () => this.exportSequence());
        this.exportSequenceBtn.addEventListener('click', () => this.exportSequence());

        // Property events
        this.clipInInput.addEventListener('change', () => this.updateClipTiming());
        this.clipOutInput.addEventListener('change', () => this.updateClipTiming());

        // Tool events
        document.getElementById('go-to-start').addEventListener('click', () => this.goToStart());
        document.getElementById('step-back').addEventListener('click', () => this.stepBack());
        document.getElementById('step-forward').addEventListener('click', () => this.stepForward());
        document.getElementById('go-to-end').addEventListener('click', () => this.goToEnd());

        // Workspace events
        document.querySelectorAll('.workspace-tab').forEach(tab => {
            tab.addEventListener('click', (e) => this.switchWorkspace(e.target.textContent));
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleKeyboard(e));
    }

    setupDragDrop() {
        const dropZone = this.dropOverlay;

        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
        });

        ['dragenter', 'dragover'].forEach(eventName => {
            dropZone.addEventListener(eventName, () => {
                dropZone.classList.add('drag-over');
            });
        });

        ['dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, () => {
                dropZone.classList.remove('drag-over');
            });
        });

        dropZone.addEventListener('drop', (e) => {
            const files = [...e.dataTransfer.files];
            const mediaFiles = files.filter(file => {
                const ext = path.extname(file.path).toLowerCase();
                return ['.mp4', '.avi', '.mov', '.wmv', '.flv', '.webm', '.mkv', '.mp3', '.wav', '.aac'].includes(ext);
            });

            if (mediaFiles.length > 0) {
                this.addMediaFiles(mediaFiles.map(f => f.path));
                if (mediaFiles[0].path.match(/\.(mp4|avi|mov|wmv|flv|webm|mkv)$/i)) {
                    this.loadVideoInProgram(mediaFiles[0].path);
                }
            }
        });
    }

    async importMedia() {
        try {
            this.setStatus('Opening file dialog...');

            const filePaths = await ipcRenderer.invoke('import-media-files');

            if (filePaths && filePaths.length > 0) {
                await this.addMediaFiles(filePaths);
                this.setStatus(`Imported ${filePaths.length} media files`);
            } else {
                this.setStatus('Import cancelled');
            }
        } catch (error) {
            console.error('Error importing media:', error);
            this.setStatus('Error importing media files');
            this.showError('Failed to import media: ' + error.message);
        }
    }

    async addMediaFiles(filePaths) {
        const mediaLibraryEl = this.mediaLibraryEl;

        // Clear empty state if present
        const emptyState = mediaLibraryEl.querySelector('.empty-media-state');
        if (emptyState) {
            emptyState.remove();
        }

        for (const filePath of filePaths) {
            const fileName = path.basename(filePath);
            const ext = path.extname(filePath).toLowerCase();
            const isVideo = ['.mp4', '.avi', '.mov', '.wmv', '.flv', '.webm', '.mkv'].includes(ext);
            const isAudio = ['.mp3', '.wav', '.aac', '.ogg', '.flac'].includes(ext);
            const isImage = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.tiff'].includes(ext);

            // Get media info for video files
            let mediaInfo = null;
            if (isVideo) {
                try {
                    mediaInfo = await ipcRenderer.invoke('get-video-info', filePath);
                } catch (error) {
                    console.warn('Could not get video info for:', fileName, error.message);
                }
            }

            const mediaItem = document.createElement('div');
            mediaItem.className = 'media-item';
            mediaItem.dataset.path = filePath;
            mediaItem.dataset.type = isVideo ? 'video' : isAudio ? 'audio' : 'image';

            const thumbnail = document.createElement('div');
            thumbnail.className = 'media-thumbnail';
            thumbnail.textContent = isVideo ? '🎬' : isAudio ? '🎵' : '📷';

            const mediaInfoDiv = document.createElement('div');
            mediaInfoDiv.className = 'media-info';

            const nameDiv = document.createElement('div');
            nameDiv.className = 'media-name';
            nameDiv.textContent = fileName;
            nameDiv.title = fileName;

            const detailsDiv = document.createElement('div');
            detailsDiv.className = 'media-details';

            if (mediaInfo) {
                const duration = this.formatTime(mediaInfo.duration);
                const resolution = mediaInfo.video ? `${mediaInfo.video.width}x${mediaInfo.video.height}` : '';
                detailsDiv.textContent = `${duration} ${resolution}`.trim();
            } else {
                detailsDiv.textContent = isVideo ? 'Video' : isAudio ? 'Audio' : 'Image';
            }

            mediaInfoDiv.appendChild(nameDiv);
            mediaInfoDiv.appendChild(detailsDiv);

            mediaItem.appendChild(thumbnail);
            mediaItem.appendChild(mediaInfoDiv);

            mediaItem.addEventListener('click', () => this.selectMediaItem(mediaItem));
            mediaItem.addEventListener('dblclick', () => {
                if (isVideo) {
                    this.loadVideoInProgram(filePath);
                }
            });

            // Make draggable to timeline
            // This logic will be handled by the Timeline class directly
            // this.makeDraggable(mediaItem);

            mediaLibraryEl.appendChild(mediaItem);
            this.mediaLibrary.push({
                path: filePath,
                name: fileName,
                type: isVideo ? 'video' : isAudio ? 'audio' : 'image',
                info: mediaInfo,
                element: mediaItem
            });
        }
    }

    makeDraggable(mediaItem) {
        mediaItem.draggable = true;

        mediaItem.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/plain', mediaItem.dataset.path);
            e.dataTransfer.setData('media-type', mediaItem.dataset.type);
            e.dataTransfer.effectAllowed = 'copy';
        });
    }

    selectMediaItem(item) {
        // Remove previous selection
        const selected = this.mediaLibraryEl.querySelector('.media-item.selected');
        if (selected) {
            selected.classList.remove('selected');
        }

        // Add selection to clicked item
        item.classList.add('selected');

        // Update properties
        const mediaData = this.mediaLibrary.find(m => m.element === item);
        if (mediaData) {
            this.updateMediaProperties(mediaData);
        }
    }

    updateMediaProperties(mediaData) {
        this.clipNameSpan.textContent = mediaData.name;

        if (mediaData.info && mediaData.info.duration) {
            this.clipDurationSpan.textContent = this.formatTime(mediaData.info.duration);
        } else {
            this.clipDurationSpan.textContent = '--';
        }
    }

    async loadVideoInProgram(filePath) {
        try {
            this.showLoading('Loading video...');

            // Get video information
            this.videoInfo = await ipcRenderer.invoke('get-video-info', filePath);

            if (!this.videoInfo) {
                this.programMonitor.src = ''; // Clear video source
                this.currentVideo = null;
                this.duration = 0; // Set duration to 0 if no info
                this.updateTimelineRuler();
                this.updatePlayhead();
                this.setStatus('Could not load video information for playback.');
                this.hideLoading();
                this.showError('Failed to load video information. Playback and editing may be limited.');
                return;
            }

            // Load video in program monitor
            this.programMonitor.src = `file://${filePath}`;
            this.currentVideo = filePath;

            // Hide drop overlay
            this.dropOverlay.style.display = 'none';

            this.setStatus('Video loaded in program monitor');
            this.hideLoading();

        } catch (error) {
            console.error('Error loading video:', error);
            this.setStatus('Error loading video');
            this.hideLoading();
            this.showError('Failed to load video: ' + error.message);
        }
    }

    onVideoLoaded() {
        this.duration = this.programMonitor.duration;
        // Delegate timeline updates to the Timeline instance
        if (this.timeline) {
            this.timeline.setDuration(this.duration);
            this.timeline.update();
        }
        this.setStatus(`Video loaded: ${this.formatTime(this.duration)}`);
    }

    onTimeUpdate() {
        this.currentTime = this.programMonitor.currentTime;
        this.currentTimeInput.value = this.formatTimecode(this.currentTime);
        // Delegate playhead update to the Timeline instance
        if (this.timeline) {
            this.timeline.setCurrentTime(this.currentTime);
        }
    }

    onVideoEnded() {
        this.isPlaying = false;
        this.playPauseBtn.innerHTML = '▶';
    }

    togglePlayPause() {
        if (!this.programMonitor.src) return;

        if (this.isPlaying) {
            this.programMonitor.pause();
            this.playPauseBtn.innerHTML = '▶';
        } else {
            this.programMonitor.play();
            this.playPauseBtn.innerHTML = '⏸';
        }
        this.isPlaying = !this.isPlaying;
    }

    goToStart() {
        if (this.programMonitor.src) {
            this.programMonitor.currentTime = 0;
        }
    }

    stepBack() {
        if (this.programMonitor.src) {
            this.programMonitor.currentTime = Math.max(0, this.programMonitor.currentTime - 1/30); // 1 frame at 30fps
        }
    }

    stepForward() {
        if (this.programMonitor.src) {
            this.programMonitor.currentTime = Math.min(this.duration, this.programMonitor.currentTime + 1/30);
        }
    }

    goToEnd() {
        if (this.programMonitor.src && this.duration) {
            this.programMonitor.currentTime = this.duration;
        }
    }

    initializeTimeline() {
        // Instantiate the Timeline class
        this.timeline = new Timeline(this);
        // Call initial update for the timeline
        this.timeline.update();
    }

    setupTimelineDragDrop() {
        // This entire method is now handled by the Timeline class
    }

    addClipToTrack(track, filePath, startTime, mediaType) {
        // Delegate adding clip to the Timeline instance
        if (this.timeline) {
            this.timeline.addClip(track.dataset.track, filePath, startTime, mediaType);
        }
        this.setStatus(`Added ${path.basename(filePath)} to ${track.dataset.track}`);
    }

    makeClipDraggable(clip) {
        // This is now handled by the Timeline class
    }

    makeClipResizable(clip, leftHandle, rightHandle) {
        // This is now handled by the Timeline class
    }

    selectTimelineClip(clip) {
        // This is now handled by the Timeline class, will update editor properties
        // The Timeline class will call a method on the editor to update properties
    }

    updateTimelineZoom(value) {
        // Delegate zoom update to the Timeline instance
        if (this.timeline) {
            this.timeline.zoom(parseInt(value) / 10);
            this.zoomDisplay.textContent = (1 / this.timeline.pixelsPerSecond).toFixed(1) + 's';
        }
    }

    updateTimelineRuler() {
        // This is now handled by the Timeline class
    }

    getTimeInterval() {
        // This is now handled by the Timeline class
        return 1; // Default return, will be removed
    }

    updatePlayhead() {
        // This is now handled by the Timeline class
    }

    startPlayheadDrag = false;

    startPlayheadDrag(e) {
        // This is now handled by the Timeline class
    }

    onPlayheadDrag(e) {
        // This is now handled by the Timeline class
    }

    endPlayheadDrag() {
        // This is now handled by the Timeline class
    }

    onTimelineClick(e) {
        // This is now handled by the Timeline class
    }

    async exportSequence() {
        if (!this.currentVideo) {
            this.showError('No video loaded to export');
            return;
        }

        try {
            const outputPath = await ipcRenderer.invoke('choose-export-location');
            if (!outputPath) return;

            this.showLoading('Exporting sequence...');

            // For now, just copy the current video
            // In a full implementation, this would render the timeline
            const fs = require('fs');
            fs.copyFileSync(this.currentVideo, outputPath);

            this.setStatus('Sequence exported successfully');
            this.hideLoading();
            this.showSuccess('Sequence exported successfully!');

        } catch (error) {
            console.error('Error exporting sequence:', error);
            this.hideLoading();
            this.showError('Failed to export sequence: ' + error.message);
        }
    }

    switchWorkspace(workspace) {
        // Update active tab
        document.querySelectorAll('.workspace-tab').forEach(tab => {
            tab.classList.remove('active');
        });

        event.target.classList.add('active');
        this.setStatus(`Switched to ${workspace} workspace`);
    }

    updateClipTiming() {
        if (!this.selectedClip) return;

        const inTime = this.parseTimecode(this.clipInInput.value);
        const outTime = this.parseTimecode(this.clipOutInput.value);
        const duration = outTime - inTime;

        if (duration > 0) {
            this.selectedClip.dataset.startTime = inTime.toString();
            this.selectedClip.dataset.duration = duration.toString();

            this.selectedClip.style.left = (inTime * this.pixelsPerSecond) + 'px';
            this.selectedClip.style.width = (duration * this.pixelsPerSecond) + 'px';
        }
    }

    handleKeyboard(event) {
        if (event.target.matches('input, select, textarea')) return;

        switch (event.code) {
            case 'Space':
                event.preventDefault();
                this.togglePlayPause();
                break;
            case 'ArrowLeft':
                event.preventDefault();
                this.stepBack();
                break;
            case 'ArrowRight':
                event.preventDefault();
                this.stepForward();
                break;
            case 'Home':
                event.preventDefault();
                this.goToStart();
                break;
            case 'End':
                event.preventDefault();
                this.goToEnd();
                break;
            case 'KeyI':
                if (event.ctrlKey || event.metaKey) {
                    event.preventDefault();
                    this.importMedia();
                }
                break;
            case 'KeyE':
                if (event.ctrlKey || event.metaKey) {
                    event.preventDefault();
                    this.exportSequence();
                }
                break;
            case 'Delete':
                if (this.selectedClip) {
                    event.preventDefault();
                    this.deleteSelectedClip();
                }
                break;
        }
    }

    deleteSelectedClip() {
        if (this.timeline && this.selectedClip) {
            this.timeline.deleteClip(this.selectedClip);
            this.selectedClip = null;
            this.setStatus('Clip deleted');
            // Clear properties
            this.clipNameSpan.textContent = '--';
            this.clipDurationSpan.textContent = '--';
            this.clipInInput.value = '00:00:00:00';
            this.clipOutInput.value = '00:00:00:00';
        }
    }

    // Utility methods
    formatTime(seconds) {
        if (isNaN(seconds)) return '00:00';

        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = Math.floor(seconds % 60);
        return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
    }

    formatTimecode(seconds) {
        if (isNaN(seconds)) return '00:00:00:00';

        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        const frames = Math.floor((seconds % 1) * 30); // Assume 30fps

        return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${frames.toString().padStart(2, '0')}`;
    }

    parseTimecode(timecode) {
        const parts = timecode.split(':').map(p => parseInt(p) || 0);
        if (parts.length === 4) {
            const [h, m, s, f] = parts;
            return h * 3600 + m * 60 + s + f / 30;
        }
        return 0;
    }

    setStatus(message) {
        this.statusMessage.textContent = message;
    }

    showLoading(message = 'Processing...') {
        this.loadingTitle.textContent = message;
        this.loadingModal.style.display = 'flex';
    }

    hideLoading() {
        this.loadingModal.style.display = 'none';
    }

    showProgress(percent) {
        this.progressArea.style.display = 'flex';
        this.progressFill.style.width = percent + '%';
        this.progressText.textContent = Math.round(percent) + '%';
    }

    hideProgress() {
        this.progressArea.style.display = 'none';
    }

    showError(message) {
        // Create a custom error modal or use alert for now
        alert('Error: ' + message);
    }

    showSuccess(message) {
        // Create a custom success notification or use alert for now
        alert('Success: ' + message);
    }
}

// Initialize the editor when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.premiereEditor = new PremiereStyleEditor();
    console.log('Premiere-style Video Editor initialized successfully');
});

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = PremiereStyleEditor;
}