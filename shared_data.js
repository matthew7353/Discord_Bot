module.exports = {
    client: null,
    currentConnection: null,
    currentSessionId: null,
    sessionChannel: null,
    pendingUploads: 0,
    uploadedFiles: 0,
    stopRequested: false,
    activeRecordings: new Map(),
    recordingsDir: '',
};