const path = require('node:path');

module.exports = {
  apps: [{
    name: 'destek-api',
    cwd: path.join(__dirname, 'backend'),
    script: path.join(__dirname, 'backend', 'dist', 'src', 'server.js'),
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    watch: false,
    exp_backoff_restart_delay: 1000,
    time: true,
    env: { NODE_ENV: 'production' },
  }],
};
