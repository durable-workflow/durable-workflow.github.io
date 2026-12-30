const PLATFORMS = [
  {
    id: 'linux-x86_64',
    label: 'Linux (x86_64)',
    shell: 'bash',
    command: 'curl -fsSL https://durable-workflow.com/install.sh | sh',
    asset: 'dw-linux-x86_64',
  },
  {
    id: 'linux-aarch64',
    label: 'Linux (arm64)',
    shell: 'bash',
    command: 'curl -fsSL https://durable-workflow.com/install.sh | sh',
    asset: 'dw-linux-aarch64',
  },
  {
    id: 'macos-aarch64',
    label: 'macOS (Apple Silicon)',
    shell: 'bash',
    command: 'curl -fsSL https://durable-workflow.com/install.sh | sh',
    asset: 'dw-macos-aarch64',
  },
  {
    id: 'macos-x86_64',
    label: 'macOS (Intel)',
    shell: 'bash',
    command: 'curl -fsSL https://durable-workflow.com/install.sh | sh',
    asset: 'dw-macos-x86_64',
  },
  {
    id: 'windows-x86_64',
    label: 'Windows (x86_64)',
    shell: 'powershell',
    command: 'irm https://durable-workflow.com/install.ps1 | iex',
    asset: 'dw-windows-x86_64.exe',
  },
];

module.exports = {PLATFORMS};
