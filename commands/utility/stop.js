const { SlashCommandBuilder } = require('discord.js');
const { joinVoiceChannel, EndBehaviorType } = require('@discordjs/voice');
const prism = require('prism-media');
const fs = require('node:fs');
const path = require('node:path');
const shared = require('../../shared_data');
const main = require('../../bot');

module.exports = {
    data: new SlashCommandBuilder().setName('stop').setDescription('Stops recordings of the session and starts transcription'),
    async execute(interaction) {
        if (shared.currentConnection) {
            shared.stopRequested = true;
            const sessionId = shared.currentSessionId;
            const channel = shared.sessionChannel;

            shared.activeRecordings.forEach((rec) => {
                if (rec.stopTimeout) clearTimeout(rec.stopTimeout);
                if (rec.audioStream && !rec.audioStream.destroyed) rec.audioStream.destroy();
                if (rec.fileStream) rec.fileStream.end();
            });
            shared.activeRecordings.clear();
            shared.currentConnection.destroy();
            shared.currentConnection = null;

            interaction.reply('⏹️ Rozłączono. Kończę wysyłkę plików...');

            // If every file already finished uploading, finalize immediately.
            // Otherwise the last fileStream 'finish' handler will do it.
            if (shared.pendingUploads === 0) {
                main.bar(sessionId, channel, shared.uploadedFiles);
            }
        }
    }
}