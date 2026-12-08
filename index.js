const { default: makeWASocket, useMultiFileAuthState, downloadContentFromMessage, DisconnectReason } = require('@whiskeysockets/baileys')
const pino = require('pino')
const fs = require('fs')
const { exec } = require('child_process')
const readline = require('readline')

const ask = (q) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  return new Promise(r => rl.question(q, a => { rl.close(); r(a) }))
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('session')
  const sock = makeWASocket({ logger: pino({ level: 'silent' }), auth: state, browser: ['Bot Son', 'Chrome', '1.0'] })
  sock.ev.on('creds.update', saveCreds)

  if (!sock.authState.creds.registered) {
    const num = await ask('Ton numero avec indicatif ex 243849132784 : ')
    const code = await sock.requestPairingCode(num.trim())
    console.log('TON CODE :', code)
    console.log('Va dans WhatsApp > Appareils lies > Lier avec numero, mets ce code vite')
  }

  sock.ev.on('connection.update', (u) => {
    if (u.connection === 'open') console.log('BOT CONNECTE ✅ Envoie lui une video')
    if (u.connection === 'close' && u.lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) start()
  })

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const m = messages[0]
    if (!m.message || m.key.fromMe) return
    const from = m.key.remoteJid
    const videoMsg = m.message.videoMessage || m.message.extendedTextMessage?.contextInfo?.quotedMessage?.videoMessage
    if (!videoMsg) {
      if (m.message.conversation) await sock.sendMessage(from, { text: 'Envoie moi une video, je te la transforme en video prete pour sticker avec son' })
      return
    }
    await sock.sendMessage(from, { text: 'Je prepare ta video... ' })
    try {
      const stream = await downloadContentFromMessage(videoMsg, 'video')
      let buf = Buffer.from([])
      for await (const chunk of stream) buf = Buffer.concat([buf, chunk])
      fs.writeFileSync('input.mp4', buf)
      exec('ffmpeg -y -i input.mp4 -vf "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2" -t 6 -c:v libx264 -c:a aac -shortest output.mp4', async (err) => {
        if (err) { await sock.sendMessage(from, { text: 'Erreur ffmpeg' }); return }
        await sock.sendMessage(from, { video: fs.readFileSync('output.mp4'), caption: 'Voila ta video prete ✅\n1. Enregistre la\n2. Va dans Stickers > Creer un sticker\n3. Choisis cette video\n4. Appuie sur Son > Son original' })
      })
    } catch (e) { console.log(e) }
  })
}
start()
