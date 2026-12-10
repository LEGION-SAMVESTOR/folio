// PM2 process file: keeps Folio running and restarts it if it stops.
//   npm run build
//   pm2 start ecosystem.config.cjs
//   pm2 save
module.exports = {
  apps: [
    {
      name: "folio",
      cwd: __dirname,
      script: "node_modules/tsx/dist/cli.mjs",
      args: "server.ts",
      interpreter: "node",
      env: { NODE_ENV: "production" },
      autorestart: true,
      max_restarts: 50,
      restart_delay: 2000,
      kill_timeout: 5000,
      time: true,
    },
  ],
};
