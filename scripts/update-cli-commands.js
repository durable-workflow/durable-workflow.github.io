// Writes src/generated/cli-commands.mdx, the command list on the CLI reference
// page, from `dw list --format=json`.
//
//   node scripts/update-cli-commands.js            download the dw that
//                                                  static/stable-releases.json names
//   node scripts/update-cli-commands.js --dw PATH  use this dw
//   ... --check                                    write nothing, fail on a difference

const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const TARGET = path.join(ROOT, 'src', 'generated', 'cli-commands.mdx');

// The order and titles of the groups. A command group without a title here
// stops the script, so that a new one gets a place on the page.
const GROUPS = [
  ['Workflows', ['workflow', 'watch', 'debug']],
  ['Batch jobs', ['batch']],
  ['Schedules', ['schedule']],
  ['Activities', ['activity']],
  ['Workers and task queues', ['worker', 'task-queue', 'scaffold']],
  ['Namespaces and search attributes', ['namespace', 'search-attribute', 'storage']],
  ['Service calls and webhooks', ['service-call', 'bridge']],
  ['Server', ['server', 'cluster', 'system']],
  ['The CLI itself', ['env', 'doctor', 'runtime', 'schema', 'upgrade', 'completion', 'list', 'help']],
];

// Options that every command has, or every command that talks to the Server.
// The page describes them once, above the list.
const SHARED = new Set([
  'help', 'silent', 'quiet', 'verbose', 'version', 'ansi', 'no-ansi', 'no-interaction', 'output', 'json',
]);
const CONNECTION = ['server', 'namespace', 'token', 'tls-verify', 'env'];

const prefix = name => name.split(':')[0];
const anchor = name => name.replaceAll(':', '-');

function escape(text) {
  return text.replaceAll('\\<', '<').replace(/[\\{}<>|*_]/g, character => ({'<': '&lt;', '>': '&gt;'}[character] ?? `\\${character}`));
}

// dw marks code in its texts with <info>, <comment> or backticks.
function prose(text) {
  return text
    .split(/(<info>[\s\S]*?<\/info>|<comment>[\s\S]*?<\/comment>|`[^`\n]+`)/)
    .map((part, index) => {
      if (index % 2 === 0) return escape(part);
      const code = part.replace(/^(<\w+>|`)|(<\/\w+>|`)$/g, '').replaceAll('\\<', '<').replaceAll('\\>', '>').replace(/\s+/g, ' ');
      return `\`${code}\``;
    })
    .join('');
}

const plain = text => text.replace(/<\/?(info|comment)>/g, '').replaceAll('\\<', '<').replaceAll('\\>', '>');
const cell = text => prose(text).replace(/`[^`]+`/g, code => code.replaceAll('|', '\\|')).replace(/\s+/g, ' ').trim();

// A help text has paragraphs, lists, and indented blocks of commands.
function help(text) {
  const blocks = text.replace(/\r/g, '').replace(/<(info|comment)>([\s\S]*?)<\/>/g, '<$1>$2</$1>')
    .replace(/<comment>([^<]*)\n-+<\/comment>/g, '<comment>$1:</comment>').split(/\n[ \t]*\n/).filter(block => block.trim());
  const out = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    if (/^<comment>[^<]*:<\/comment>$/.test(block.trim())) {
      out.push({text: plain(block.trim())});
    } else if (lines.every(line => /^\s{2,}/.test(line)) && !/^\s*- /.test(block)) {
      const indent = Math.min(...lines.map(line => line.search(/\S/)));
      const code = lines.map(line => plain(line.slice(indent))).join('\n');
      const last = out.at(-1);
      if (last?.code) last.code += `\n\n${code}`;
      else out.push({code});
    } else {
      out.push({text: prose(lines.map(line => line.replace(/^ {2}(?=- | {2})/, '')).join('\n'))});
    }
  }
  const language = code => /^(dw|curl|eval|source) /m.test(code) ? 'bash' : 'text';
  return out.map(part => part.code ? `\`\`\`${language(part.code)}\n${part.code}\n\`\`\`` : part.text).join('\n\n');
}

function renderCommand(command) {
  const args = Object.values(command.definition.arguments);
  const options = Object.values(command.definition.options);
  const names = options.map(option => option.name.slice(2));
  const own = options.filter((option, index) => !SHARED.has(names[index])
    && !option.description.startsWith('Refused:')
    && !(names.includes('env') && CONNECTION.includes(names[index])));
  const words = args.map(arg => {
    const word = `<${arg.name}>${arg.is_array ? '...' : ''}`;
    return arg.is_required ? word : `[${word}]`;
  });
  const out = [
    `### dw ${command.name} {#${anchor(command.name)}}`,
    `${prose(command.description.replace(/\.$/, ''))}.`,
    `\`\`\`bash\n${['dw', command.name, ...words, ...(own.length ? ['[options]'] : [])].join(' ')}\n\`\`\``,
  ];
  const rows = [
    ...args.map(arg => [`\`${arg.name}\``, arg.description]),
    ...own.map(option => {
      const long = option.accept_value ? `${option.name}=…` : option.name;
      const shown = option.shortcut ? `\`${option.shortcut}\`, \`${long}\`` : `\`${long}\``;
      const standard = option.accept_value && option.default !== null && !Array.isArray(option.default) && option.default !== ''
        && !/default/i.test(option.description)
        ? `. Default: <info>${option.default}</info>` : '';
      const repeat = option.is_multiple ? '. Can be repeated' : '';
      return [shown, option.description.replace(/\.$/, '') + standard + repeat];
    }),
  ];
  if (rows.length) out.push(['| Argument or option | Meaning |', '| --- | --- |', ...rows.map(([name, text]) => `| ${name} | ${cell(text)} |`)].join('\n'));
  const more = help(command.help);
  if (more) out.push(`<details>\n<summary>More about dw ${command.name}</summary>\n\n${more}\n\n</details>`);
  return out.join('\n\n');
}

function render(list) {
  const visible = list.commands.filter(command => !command.hidden);
  const known = new Set(GROUPS.flatMap(([, prefixes]) => prefixes));
  const missing = [...new Set(visible.map(command => prefix(command.name)).filter(name => !known.has(name)))];
  if (missing.length) throw new Error(`Add these command groups to GROUPS in scripts/update-cli-commands.js: ${missing.join(', ')}`);
  return [
    '{/* Generated by scripts/update-cli-commands.js. Do not edit. */}',
    ...GROUPS.flatMap(([title, prefixes]) => {
      const commands = prefixes.flatMap(name => visible.filter(command => prefix(command.name) === name));
      return [`## ${title} {#${title.toLowerCase().replaceAll(' ', '-')}-commands}`, ...commands.map(renderCommand)];
    }),
  ].join('\n\n') + '\n';
}

async function download() {
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'static', 'stable-releases.json'), 'utf8')).artifacts.cli;
  const asset = `dw-${{linux: 'linux', darwin: 'macos'}[process.platform]}-${{x64: 'x86_64', arm64: 'aarch64'}[process.arch]}`;
  const base = `https://github.com/durable-workflow/cli/releases/download/${version}`;
  const read = async name => {
    const response = await fetch(`${base}/${name}`);
    if (!response.ok) throw new Error(`${base}/${name} answered ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  };
  const [binary, sums] = await Promise.all([read(asset), read('SHA256SUMS')]);
  const digest = createHash('sha256').update(binary).digest('hex');
  if (!sums.toString().split('\n').some(line => line.trim().split(/\s+\*?/).join(' ') === `${digest} ${asset}`)) {
    throw new Error(`${asset} ${version} doesn't match SHA256SUMS`);
  }
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dw-')), 'dw');
  fs.writeFileSync(file, binary, {mode: 0o755});
  return file;
}

async function main(argv) {
  const at = argv.indexOf('--dw');
  const dw = at === -1 ? await download() : path.resolve(argv[at + 1]);
  // The examples of `dw completion` name the reader's shell.
  const env = {...process.env, SHELL: '/bin/bash'};
  const list = execFileSync(dw, ['list', '--format=json'], {encoding: 'utf8', maxBuffer: 1 << 26, env});
  // Some help texts name the program by its path. dw writes a slash as \/.
  const text = render(JSON.parse(list.replaceAll('\\/', '/').replaceAll(dw, 'dw')));
  if (!argv.includes('--check')) {
    fs.mkdirSync(path.dirname(TARGET), {recursive: true});
    fs.writeFileSync(TARGET, text);
    return;
  }
  if (!fs.existsSync(TARGET) || fs.readFileSync(TARGET, 'utf8') !== text) {
    throw new Error('The command list is out of date. Run: node scripts/update-cli-commands.js');
  }
  console.log('The command list matches dw.');
}

// llms-full.txt is made from the Markdown files, so it gets the list in place
// of the component.
function expandCliCommands(content) {
  return content.replace(/^<CliCommands \/>$/m, () => fs.readFileSync(TARGET, 'utf8').replace(/^\{\/\*.*\*\/\}\n\n/, ''));
}

if (require.main === module) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = {expandCliCommands, render};
