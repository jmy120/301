/* Run the viewer unit suite and render every diagram in each supplied real model. */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const args = process.argv.slice(2);
const output = args.shift();
const models = args;
if (!output || !models.length) {
    console.error('Usage: node tools/viewer-regression.cjs <output-dir> <real-model.json> [more-models.json ...]');
    process.exit(2);
}

const root = path.resolve(__dirname, '..');
const jsTests = path.join(root, 'src/test/js');
const tests = fs.readdirSync(jsTests).filter(name => name.endsWith('.test.cjs')).map(name => path.join(jsTests, name));
const out = path.resolve(output);
fs.mkdirSync(out, { recursive: true });

function run(label, command, commandArgs, options = {}) {
    console.log(`\n[${label}] ${command} ${commandArgs.join(' ')}`);
    const result = spawnSync(command, commandArgs, { cwd: root, encoding: 'utf8', stdio: 'inherit', ...options });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${label} failed with exit code ${result.status}`);
}

try {
    run('viewer unit tests', process.execPath, ['--test', ...tests]);
    const modelReports = [];
    for (const [index, inputArg] of models.entries()) {
        const input = path.resolve(inputArg);
        if (!fs.existsSync(input)) throw new Error(`Model file not found: ${input}`);
        const model = JSON.parse(fs.readFileSync(input, 'utf8'));
        const name = `${String(index + 1).padStart(2, '0')}_${path.basename(input, path.extname(input)).replace(/[^\w.-]+/g, '_')}`;
        const modelOut = path.join(out, name);
        run(`real model ${path.basename(input)}`, process.execPath,
            [path.join(__dirname, 'diagram-audit.cjs'), input, modelOut]);
        const audit = JSON.parse(fs.readFileSync(path.join(modelOut, 'audit.json'), 'utf8'));
        modelReports.push({ file: input, output: modelOut, ...audit.summary });
    }

    const report = {
        generatedAt: new Date().toISOString(),
        viewerBuild: modelReports.map(row => row.build),
        models: modelReports,
        totals: modelReports.reduce((sum, row) => {
            for (const key of ['diagrams', 'renderFailures', 'omittedRoutes', 'changedRoutes', 'sourcePathChanges', 'textCount'])
                sum[key] = (sum[key] || 0) + (row[key] || 0);
            return sum;
        }, {})
    };
    const reportPath = path.join(out, 'viewer-regression.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log('\nViewer regression summary:');
    console.log(JSON.stringify(report.totals, null, 2));
    console.log(`Full audit: ${reportPath}`);
    if (report.totals.renderFailures) process.exitCode = 1;
} catch (error) {
    console.error(error.stack || error.message);
    process.exitCode = 1;
}
