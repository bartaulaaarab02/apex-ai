const { spawn } = require("node:child_process");

const electronPath = require("electron");
const child = spawn(electronPath, ["."], {
  env: {
    ...process.env,
    VITE_DEV_SERVER_URL: "http://127.0.0.1:5173",
  },
  stdio: "inherit",
});

child.on("error", (error) => {
  console.error("Could not launch the Electron development app:", error);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  if (typeof code === "number") process.exitCode = code;
});
