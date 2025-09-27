// src/renderer/timeline.js

const path = require('path');

class Timeline {
    constructor(editor) {
        this.editor = editor;
        this.container = document.getElementById('timeline-content'); // Changed to timeline-content
        this.ruler = document.getElementById('timeline-ruler');
        this.playhead = document.getElementById('playhead');
        // Tracks will be dynamically added or managed from editor.tracks
        this.videoTrack = this.editor.tracks.V1;
        this.audioTrack = this.editor.tracks.A1; // Assuming A1 is the primary audio track

        this.pixelsPerSecond = 10; // Match editor's initial value
        this.duration = 0;
        this.currentTime = 0;
        this.isDragging = false;
        this.dragStartX = 0;
        this.dragStartTime = 0;

        this.clips = [];
        this.selectedClip = null;

        this.init();
    }

    init() {
        this.setupRuler();
        this.bindEvents();
    }

    setupRuler() {
        this.ruler.innerHTML = '';

        if (!this.duration) return;

        const rulerWidth = this.duration * this.pixelsPerSecond;
        this.ruler.style.width = rulerWidth + 'px';

        // Create time markers
        const interval = this.getTimeInterval();
        for (let time = 0; time <= this.duration; time += interval) {
            const marker = document.createElement('div');
            marker.className = 'time-marker';
            marker.style.left = (time * this.pixelsPerSecond) + 'px';
            marker.style.position = 'absolute';
            marker.style.height = '100%';
            marker.style.borderLeft = '1px solid #666';
            marker.style.fontSize = '10px';
            marker.style.color = '#ccc';
            marker.style.paddingLeft = '2px';
            marker.textContent = this.formatTime(time);

            this.ruler.appendChild(marker);
        }
    }

    getTimeInterval() {
        // Determine appropriate time interval based on zoom level
        const visibleDuration = this.container.offsetWidth / this.pixelsPerSecond;

        if (visibleDuration > 3600) return 600; // 10 minutes
        if (visibleDuration > 1800) return 300; // 5 minutes
        if (visibleDuration > 600) return 60;   // 1 minute
        if (visibleDuration > 120) return 30;   // 30 seconds
        if (visibleDuration > 60) return 10;    // 10 seconds
        if (visibleDuration > 30) return 5;     // 5 seconds
        return 1; // 1 second
    }

    bindEvents() {
        // Timeline click for seeking
        this.container.addEventListener('click', (e) => this.onTimelineClick(e));

        // Playhead dragging
        this.playhead.addEventListener('mousedown', (e) => this.startPlayheadDrag(e));
        document.addEventListener('mousemove', (e) => this.onPlayheadDrag(e));
        document.addEventListener('mouseup', () => this.endPlayheadDrag());

        // Clip dragging
        this.container.addEventListener('mousedown', (e) => this.onClipMouseDown(e));
        document.addEventListener('mousemove', (e) => this.onClipMouseMove(e));
        document.addEventListener('mouseup', () => this.onClipMouseUp());

        // Wheel zoom
        this.container.addEventListener('wheel', (e) => this.onWheel(e));
    }

    onTimelineClick(e) {
        if (e.target.closest('.timeline-clip') || e.target === this.playhead) return;

        const rect = this.container.getBoundingClientRect();
        const trackHeaderWidth = 80; // Assuming this is consistent with CSS
        const clickX = e.clientX - rect.left - trackHeaderWidth;

        if (clickX < 0) return;

        // Calculate click time based on the entire duration, not just visible width
        const clickTime = Math.max(0, Math.min(this.duration, clickX / this.pixelsPerSecond));

        if (clickTime >= 0 && clickTime <= this.duration) {
            this.setCurrentTime(clickTime);
            if (this.editor.programMonitor.src) {
                this.editor.programMonitor.currentTime = clickTime;
            }
            this.editor.currentTimeInput.value = this.editor.formatTimecode(clickTime); // Update editor's time display
        }
    }

    startPlayheadDrag(e) {
        this.isDragging = true;
        this.dragStartX = e.clientX;
        this.dragStartTime = this.currentTime;
        e.preventDefault();
    }

    onPlayheadDrag(e) {
        if (!this.isDragging) return;

        const rect = this.container.getBoundingClientRect();
        const trackHeaderWidth = 80; // Assuming this is consistent with CSS
        const x = e.clientX - rect.left - trackHeaderWidth;

        const newTime = Math.max(0, Math.min(this.duration, x / this.pixelsPerSecond));

        this.setCurrentTime(newTime);
        if (this.editor.programMonitor.src) {
            this.editor.programMonitor.currentTime = newTime;
        }
        this.editor.currentTimeInput.value = this.editor.formatTimecode(newTime); // Update editor's time display
    }

    endPlayheadDrag() {
        this.isDragging = false;
    }

    onClipMouseDown(e) {
        const clip = e.target.closest('.timeline-clip');
        if (!clip) return;

        this.selectClip(clip);

        // Start drag
        this.draggedClip = clip;
        this.dragStartX = e.clientX;
        this.dragStartLeft = parseInt(clip.style.left) || 0;

        e.preventDefault();
    }

    onClipMouseMove(e) {
        if (!this.draggedClip) return;

        const deltaX = e.clientX - this.dragStartX;
        const newLeft = Math.max(0, this.dragStartLeft + deltaX);

        this.draggedClip.style.left = newLeft + 'px';

        // Update clip start time
        const newStartTime = newLeft / this.pixelsPerSecond;
        this.draggedClip.dataset.start = newStartTime.toString();
    }

    onClipMouseUp() {
        this.draggedClip = null;
    }

    onWheel(e) {
        e.preventDefault();

        const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
        this.pixelsPerSecond = Math.max(5, Math.min(100, this.pixelsPerSecond * zoomFactor));

        this.update();
    }

    addClip(trackName, filePath, startTime = 0, mediaType) {
        const fileName = path.basename(filePath, path.extname(filePath));
        const mediaData = this.editor.mediaLibrary.find(m => m.path === filePath);
        const clipDuration = mediaData?.info?.duration || 10; // Default 10 seconds if no info

        const trackElement = this.editor.tracks[trackName];
        if (!trackElement) {
            console.error('Invalid track name:', trackName);
            return;
        }

        const clip = this.createClipElement(fileName, filePath, startTime, clipDuration, mediaType);
        trackElement.appendChild(clip);

        this.clips.push({
            filePath,
            startTime,
            duration: clipDuration,
            type: mediaType,
            element: clip
        });

        this.update(); // Update timeline to reflect new clip
    }

    createClipElement(name, filePath, startTime, duration, type) {
        const clip = document.createElement('div');
        clip.className = `timeline-clip ${type}`;
        clip.innerHTML = `<span class="clip-name">${name}</span>`;

        clip.style.left = (startTime * this.pixelsPerSecond) + 'px';
        clip.style.width = (duration * this.pixelsPerSecond) + 'px';

        clip.dataset.path = filePath;
        clip.dataset.start = startTime.toString();
        clip.dataset.duration = duration.toString();
        clip.dataset.type = type;

        clip.addEventListener('click', (e) => {
            e.stopPropagation(); // Prevent timeline click from overriding
            this.selectClip(clip);
        });
        clip.addEventListener('dblclick', () => {
            if (type === 'video') {
                this.editor.loadVideoInProgram(filePath);
            }
        });

        // Resize handles
        const leftHandle = document.createElement('div');
        leftHandle.className = 'resize-handle left';
        const rightHandle = document.createElement('div');
        rightHandle.className = 'resize-handle right';

        clip.appendChild(leftHandle);
        clip.appendChild(rightHandle);

        // Bind resize events
        this.bindResizeEvents(clip, leftHandle, rightHandle);
        this.makeClipDraggable(clip); // Make clip draggable

        return clip;
    }

    bindResizeEvents(clip, leftHandle, rightHandle) {
        let isResizing = false;
        let resizeType = null;
        let resizeStartX = 0;
        let resizeStartWidth = 0;
        let resizeStartLeft = 0;

        const startResize = (e, type) => {
            isResizing = true;
            resizeType = type;
            resizeStartX = e.clientX;
            resizeStartWidth = parseInt(clip.style.width);
            resizeStartLeft = parseInt(clip.style.left);
            e.stopPropagation();
            e.preventDefault();
        };

        leftHandle.addEventListener('mousedown', (e) => startResize(e, 'left'));
        rightHandle.addEventListener('mousedown', (e) => startResize(e, 'right'));

        const onMouseMove = (e) => {
            if (!isResizing) return;

            const deltaX = e.clientX - resizeStartX;

            if (resizeType === 'left') {
                const newLeft = Math.max(0, resizeStartLeft + deltaX);
                const newWidth = Math.max(20, resizeStartWidth - deltaX);

                clip.style.left = newLeft + 'px';
                clip.style.width = newWidth + 'px';

                clip.dataset.start = (newLeft / this.pixelsPerSecond).toString();
                clip.dataset.duration = (newWidth / this.pixelsPerSecond).toString();
            } else if (resizeType === 'right') {
                const newWidth = Math.max(20, resizeStartWidth + deltaX);

                clip.style.width = newWidth + 'px';
                clip.dataset.duration = (newWidth / this.pixelsPerSecond).toString();
            }
        };

        const onMouseUp = () => {
            isResizing = false;
            resizeType = null;
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    }

    selectClip(clip) {
        // Remove previous selection
        const selected = this.container.querySelector('.timeline-clip.selected');
        if (selected) {
            selected.classList.remove('selected');
        }

        // Select new clip
        clip.classList.add('selected');
        this.selectedClip = clip;

        // Update editor selection
        this.editor.selectedClip = clip;

        // Update properties panel in editor
        const start = parseFloat(clip.dataset.start) || 0;
        const duration = parseFloat(clip.dataset.duration) || 0;
        this.editor.clipInInput.value = this.editor.formatTimecode(start);
        this.editor.clipOutInput.value = this.editor.formatTimecode(start + duration);
        this.editor.clipNameSpan.textContent = path.basename(clip.dataset.path, path.extname(clip.dataset.path));
        this.editor.clipDurationSpan.textContent = this.editor.formatTime(duration);
    }

    editClip(clip) {
        // Open clip properties dialog or inline editor
        console.log('Edit clip:', clip.dataset.path);
    }

    deleteClip(clipElement) {
        if (!clipElement) return;

        const clipDataIndex = this.clips.findIndex(c => c.element === clipElement);

        if (clipDataIndex > -1) {
            this.clips[clipDataIndex].element.remove();
            this.clips.splice(clipDataIndex, 1);
        }

        if (this.selectedClip === clipElement) {
            this.selectedClip = null;
            this.editor.selectedClip = null;
            // Clear properties in editor
            this.editor.clipNameSpan.textContent = '--';
            this.editor.clipDurationSpan.textContent = '--';
            this.editor.clipInInput.value = '00:00:00:00';
            this.editor.clipOutInput.value = '00:00:00:00';
        }
        this.update();
    }

    setDuration(duration) {
        this.duration = duration;
        this.setupRuler();
        this.update();
    }

    setCurrentTime(time) {
        this.currentTime = time;
        this.updatePlayhead();
    }

    updatePlayhead() {
        const trackHeaderWidth = 80;
        const position = (this.currentTime * this.pixelsPerSecond) + trackHeaderWidth;
        this.playhead.style.left = position + 'px';
    }

    update() {
        this.setupRuler();

        // Update all clips
        document.querySelectorAll('.timeline-clip').forEach(clip => {
            const start = parseFloat(clip.dataset.start) || 0;
            const duration = parseFloat(clip.dataset.duration) || 0;

            clip.style.left = (start * this.pixelsPerSecond) + 'px';
            clip.style.width = (duration * this.pixelsPerSecond) + 'px';
        });

        this.updatePlayhead();
    }

    zoom(newPixelsPerSecond) {
        this.pixelsPerSecond = Math.max(5, Math.min(100, newPixelsPerSecond));
        this.update();
    }

    // Snap to grid functionality
    snapToGrid(position) {
        const gridSize = this.pixelsPerSecond; // 1 second grid
        return Math.round(position / gridSize) * gridSize;
    }

    // Get timeline state for export
    getTimelineData() {
        return this.clips.map(clip => ({
            filePath: clip.filePath,
            startTime: clip.startTime,
            duration: clip.duration
        }));
    }

    // Load timeline from data
    loadTimelineData(data) {
        this.clearTimeline();
        data.forEach(clipData => {
            this.addClip(clipData.filePath, clipData.startTime, clipData.duration);
        });
    }

    clearTimeline() {
        this.videoTrack.innerHTML = '';
        this.audioTrack.innerHTML = '';
        this.clips = [];
        this.selectedClip = null;
    }

    // Utility method
    formatTime(seconds) {
        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = Math.floor(seconds % 60);
        return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
    }

    makeClipDraggable(clip) {
        let isDragging = false;
        let dragStartX = 0;
        let clipStartX = 0;

        clip.addEventListener('mousedown', (e) => {
            if (e.target.classList.contains('resize-handle')) return;

            isDragging = true;
            dragStartX = e.clientX;
            clipStartX = parseInt(clip.style.left) || 0;

            clip.style.zIndex = '10';
            e.preventDefault();
        });

        const onMouseMove = (e) => {
            if (!isDragging) return;

            const deltaX = e.clientX - dragStartX;
            const newLeft = Math.max(0, clipStartX + deltaX);

            clip.style.left = newLeft + 'px';

            // Update data
            const newStartTime = newLeft / this.pixelsPerSecond;
            clip.dataset.start = newStartTime.toString();
        };

        const onMouseUp = () => {
            if (isDragging) {
                isDragging = false;
                clip.style.zIndex = '';
                this.editor.updateClipTiming(); // Update editor's property panel after drag
            }
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = Timeline;
}