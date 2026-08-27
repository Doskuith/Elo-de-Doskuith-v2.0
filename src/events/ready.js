module.exports = {
  name: 'ready',
  once: true,
  execute(client) {
    console.log(`✅ Elo by Anddy v2 conectado como ${client.user.tag}`);
    client.user.setActivity('4v4 Haxball | /help');
  }
};
