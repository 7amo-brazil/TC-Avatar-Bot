'use strict';

function viewerOf(interaction) {
  const user = interaction.user;
  return {
    id: user.id,
    name: interaction.member?.displayName || user.globalName || user.username,
    username: user.username,
  };
}

module.exports = { viewerOf };
