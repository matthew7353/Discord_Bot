const { SlashCommandBuilder } = require('discord.js');
const { joinVoiceChannel, EndBehaviorType } = require('@discordjs/voice');
const prism = require('prism-media');
const fs = require('node:fs');
const path = require('node:path');
const shared = require('../../shared_data');
const main = require('../../bot');

module.exports = {
	data: new SlashCommandBuilder().setName('start').setDescription('Starts recording of the session'),
    async execute(interaction) {
        const voiceChannel = interaction.member.voice.channel;
        if (!voiceChannel) return await interaction.reply('Wejdź na kanał głosowy!');

        shared.currentSessionId = Date.now().toString();
        shared.sessionChannel = interaction.channel;
        shared.pendingUploads = 0;
        shared.uploadedFiles = 0;
        shared.stopRequested = false;

        shared.currentConnection = joinVoiceChannel({
            channelId: voiceChannel.id,
            guildId: interaction.guild.id,
            adapterCreator: interaction.guild.voiceAdapterCreator,
            selfDeaf: false,
        });
        shared.currentConnection.on('error', (err) => console.error(`[VOICE BŁĄD] ${err.message}`));


        interaction.reply(
            `🎤 Nasłuchuję na **${voiceChannel.name}**. (sesja: ${shared.currentSessionId})`
    	);

        const receiver = shared.currentConnection.receiver;

        receiver.speaking.on('start', (userId) => {
            if (shared.activeRecordings.has(userId)) {
                const existing = shared.activeRecordings.get(userId);
                if (existing.stopTimeout) clearTimeout(existing.stopTimeout);
                return;
            }

            const user = shared.client.users.cache.get(userId);
            // transcribe.py parsuje nazwę jako audio_<user>_<timestamp>.pcm (split po "_"),
            // więc nick nie może zawierać "_" ani znaków niebezpiecznych w ścieżce.
            const userName = (user ? user.username : userId).replace(/[^A-Za-z0-9.-]/g, '-');

            const sessionId = shared.currentSessionId;
            const timestamp = Date.now();
            const localFilename = path.join(shared.recordingsDir, `audio_${userName}_${timestamp}.pcm`);
            const blobName = `sessions/${sessionId}/audio_${userName}_${timestamp}.pcm`;

            console.log(`[START] 🎙️ Nagrywanie dla: ${userName}`);

            shared.pendingUploads += 1;

            const fileStream = fs.createWriteStream(localFilename);
            // Bez tego handlera błąd zapisu (np. write after end) wywaliłby cały proces.
            fileStream.on('error', (err) => console.error(`[PLIK BŁĄD] ${path.basename(localFilename)}: ${err.message}`));

            fileStream.on('finish', async () => {
                try {
                    await main.foo(localFilename, blobName);
                    shared.uploadedFiles += 1;
                } catch (error) {
                    console.error(`[AZURE BŁĄD] ❌ Krytyczny błąd wysyłki: ${error.message}`);
                } finally {
                    shared.pendingUploads -= 1;
                    if (shared.stopRequested && shared.pendingUploads === 0) {
                        finalizeSession(sessionId, shared.sessionChannel, shared.uploadedFiles);
                    }
                }
            });

            const audioStream = receiver.subscribe(userId, { end: { behavior: EndBehaviorType.Manual } });
            const opusDecoder = new prism.opus.Decoder({ rate: 48000, channels: 2, frameSize: 960 });

            audioStream.on('error', (err) => console.error(`[Audio BŁĄD]: ${err.message}`));
            opusDecoder.on('error', (err) => console.error(`[Decoder BŁĄD]: ${err.message}`));

            audioStream.pipe(opusDecoder).pipe(fileStream);

            shared.activeRecordings.set(userId, { audioStream, fileStream, userName, stopTimeout: null });
        });

        receiver.speaking.on('end', (userId) => {
            const rec = shared.activeRecordings.get(userId);
            if (!rec) return;

            rec.stopTimeout = setTimeout(() => {
                console.log(`[CISZA] 🛑 3s u ${rec.userName} -> Zamykam.`);
                if (rec.audioStream && !rec.audioStream.destroyed) rec.audioStream.destroy();
                if (rec.fileStream) rec.fileStream.end();
                shared.activeRecordings.delete(userId);
            }, 3000);
        });
    }
}