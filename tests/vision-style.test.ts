import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { ProviderError, visionConfigProblems } from '../backend/provider.ts';
import { runStyleFixture, styleBatchChecks, styleFixtures } from '../backend/vision-style.ts';
import type { StyleOutput } from '../backend/vision-style.ts';

const execFileAsync = promisify(execFile);
const model = 'cx/gpt-6.2-sol';
const config = { base: new URL('http://localhost:20128/v1'), key: 'fixture-only', model, timeout: 1_500 };

const sample: StyleOutput = {
  visual: { contour: 'round', eyewear: 'none' },
  hairstyle: { title: 'Belah samping natural', reason: 'Rambut lurus dan pendek tidak perlu dipanjangkan dahulu.', step: 'Arahkan rambut lembap ke samping dengan sisir.' },
  eyewear: { title: 'Bingkai persegi lembut', reason: 'Garis bingkai memberi kontras dengan kontur bulat pada gambar.', step: 'Coba bingkai yang tidak menekan pelipis.' },
  palette: { direction: 'warm', comparisons: ['Olive + cream', 'Navy + stone'], step: 'Bandingkan kain di cahaya alami yang sama.' },
  outfit: { title: 'Kemeja luar olive', reason: 'Lapisan ringan sesuai kebutuhan kasual.', step: 'Padukan kemeja luar olive, kaus cream, dan celana gelap.' },
  grooming: { title: 'Rapikan dengan sisir', reason: 'Sesuai pilihan tanpa produk.', step: 'Sisir mengikuti arah tumbuh.', product: 'none', minutes: 3 },
  plan: ['Coba belahan hari ini.', 'Besok bandingkan dua bingkai.', 'Akhir pekan ulangi outfit favorit.'],
};

const elongatedSample: StyleOutput = {
  ...sample,
  visual: { contour: 'elongated', eyewear: 'rectangular' },
  hairstyle: { title: 'Layer ikal lembut di samping', reason: 'Menambah lebar visual untuk rambut ikal panjang.', step: 'Bentuk ikal di sisi wajah tanpa menarik rambut terlalu lurus ke bawah.' },
  eyewear: { title: 'Pertahankan bingkai persegi seimbang', reason: 'Bingkai kotak pada gambar sudah memberi struktur tegas.', step: 'Periksa jembatan hidung agar bingkai tidak turun saat dipakai formal.' },
  palette: { direction: 'cool', comparisons: ['Slate blue + chalk', 'Charcoal + berry'], step: 'Bandingkan kedua paduan kain di cahaya alami yang sama.' },
  outfit: { title: 'Blazer biru tua formal', reason: 'Potongan terstruktur mendukung acara formal.', step: 'Padukan blazer biru tua, kemeja chalk, dan celana abu gelap.' },
  grooming: { title: 'Serum ringan anti kusut', reason: 'Sesuai preferensi dasar dan durasi maksimal 15 menit.', step: 'Ratakan sedikit di ujung rambut lembap lalu rapikan.', product: 'optional', minutes: 12 },
  plan: ['Siapkan paduan blazer dan kemeja.', 'Rapikan ikal samping sebelum acara.', 'Evaluasi kenyamanan bingkai di akhir hari.'],
};

const coveredSample: StyleOutput = {
  ...sample,
  visual: { contour: 'unclear', eyewear: 'unclear' },
  hairstyle: { title: 'Lipatan penutup kepala seimbang', reason: 'Area rambut dan wajah tertutup sehingga fokus pada bingkai penutup kepala.', step: 'Atur lipatan sisi agar seimbang tanpa menebak bentuk rambut.' },
  eyewear: { title: 'Uji bingkai tanpa menekan pelipis', reason: 'Area mata tertutup pada gambar sehingga bentuk bingkai saat ini tidak dapat dipastikan.', step: 'Jika memakai kacamata, pastikan gagang nyaman di balik penutup kepala.' },
  palette: { direction: 'explore', comparisons: ['Olive + stone', 'Navy + cream'], step: 'Bandingkan dua set warna kain di cahaya yang sama untuk eksplorasi awal.' },
  outfit: { title: 'Overshirt kasual netral', reason: 'Kombinasi kasual yang mudah dipadukan setiap hari.', step: 'Pasangkan overshirt stone, kaus putih lembut, dan celana navy.' },
  grooming: { title: 'Rutinitas cepat tanpa produk', reason: 'Mengikuti target rutinitas cepat di bawah 5 menit tanpa produk.', step: 'Rapikan lipatan kain dan cek kerapian kerah dalam satu langkah.', product: 'none', minutes: 4 },
  plan: ['Atur lipatan penutup kepala di pagi hari.', 'Siapkan set overshirt kasual netral.', 'Bandingkan dua kombinasi warna di cahaya pagi.'],
};

test('preflight reports missing prerequisites without revealing values', () => {
  assert.deepEqual(visionConfigProblems({}), ['AI_API_KEY', 'AI_APPROVED_MODELS']);
  assert.deepEqual(visionConfigProblems({ AI_API_KEY: 'fixture-only', AI_APPROVED_MODELS: model, AI_TIMEOUT_MS: '60000' }), []);
  assert.deepEqual(visionConfigProblems({ AI_API_KEY: 'fixture-only', AI_APPROVED_MODELS: model, AI_BASE_URL: 'http://127.0.0.1:20128/v1', AI_FALLBACK_MODEL: 'other/model', AI_TIMEOUT_MS: '60001' }), ['AI_BASE_URL', 'AI_FALLBACK_MODEL', 'AI_TIMEOUT_MS']);
});

test('synthetic Vision wire contract separates pixel answers from context and rejects invalid/unsafe structure', async t => {
  let output: unknown = sample;
  let sentFixture = 0;
  const request = t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    const input = body.messages[1].content;
    assert.equal(body.model, model);
    assert.deepEqual(body.response_format, { type: 'json_object' });
    assert.equal(init.redirect, 'manual');
    assert.equal(input[0].type, 'text');
    const context = JSON.parse(input[0].text);
    assert.deepEqual(Object.keys(context).sort(), ['preferences', 'tfjsFixture']);
    assert.equal(input[1].type, 'image_url');
    const png = Buffer.from(input[1].image_url.url.split(',')[1], 'base64');
    assert.equal(png.readUInt32BE(16), 384);
    assert.equal(png.readUInt32BE(20), 384);
    sentFixture++;
    return Response.json({ model, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(output) } }] });
  });
  const [round, long, covered] = styleFixtures;
  assert.equal(new Set(styleFixtures.map(fixture => fixture.image())).size, 3);
  const roundResult = await runStyleFixture(config, round);
  assert.deepEqual(roundResult.output, sample);
  assert.deepEqual(roundResult.checks, { contour: true, eyewear: true, palette: true, time: true, product: true, plan: true });
  const contrast = await runStyleFixture(config, long);
  assert.equal(contrast.checks.contour, false);
  assert.equal(contrast.checks.eyewear, false);
  assert.equal(contrast.checks.palette, false);
  assert.equal((await runStyleFixture(config, covered)).checks.contour, false);
  output = { ...sample, visual: { ...sample.visual, ratio: 1.32 } };
  await assert.rejects(runStyleFixture(config, round), (e: unknown) => e instanceof ProviderError && e.code === 'invalid_response');
  output = { ...sample, grooming: { ...sample.grooming, minutes: 10, product: 'optional' }, plan: ['Langkah sama.', 'langkah sama.', 'Langkah ketiga.'] };
  const mismatch = await runStyleFixture(config, round);
  assert.equal(mismatch.checks.time, false);
  assert.equal(mismatch.checks.product, false);
  assert.equal(mismatch.checks.plan, false);

  output = elongatedSample;
  const elongatedResult = await runStyleFixture(config, long);
  assert.deepEqual(elongatedResult.checks, { contour: true, eyewear: true, palette: true, time: true, product: true, plan: true });

  output = coveredSample;
  const coveredResult = await runStyleFixture(config, covered);
  assert.deepEqual(coveredResult.checks, { contour: true, eyewear: true, palette: true, time: true, product: true, plan: true });

  assert.deepEqual(styleBatchChecks([roundResult, elongatedResult, coveredResult]), { distinctHairstyles: true, distinctOutfits: true });
  assert.deepEqual(styleBatchChecks([roundResult, { output: { ...elongatedSample, hairstyle: sample.hairstyle, outfit: sample.outfit } }, { output: { ...coveredSample, hairstyle: sample.hairstyle, outfit: sample.outfit } }]), { distinctHairstyles: false, distinctOutfits: false });
  assert.deepEqual(styleBatchChecks([roundResult, elongatedResult]), { distinctHairstyles: false, distinctOutfits: false });

  await assert.rejects(runStyleFixture({ ...config, base: new URL('https://example.invalid/v1') }, round));
  assert.equal(request.mock.callCount(), 7);
  assert.equal(sentFixture, 7);
});

test('vision-style-probe CLI prepares dry-run fixtures and fails closed when --live lacks prerequisites', async () => {
  const probeScript = resolve('backend/vision-style-probe.ts');
  const workdir = await mkdtemp(join(tmpdir(), 'visora-probe-'));
  try {
    const cleanEnv = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
    const dry = await execFileAsync(process.execPath, [probeScript], { cwd: workdir, env: cleanEnv });
    const drySummary = JSON.parse(dry.stdout);
    assert.equal(drySummary.status, 'PREPARED_NO_INFERENCE');
    assert.equal(drySummary.inferenceAttempts, 0);
    assert.deepEqual(drySummary.missingOrInvalid, ['AI_API_KEY', 'AI_APPROVED_MODELS']);
    const dryResults = JSON.parse(await readFile(join(workdir, drySummary.evidence), 'utf8'));
    assert.equal(dryResults.live, false);
    assert.equal(dryResults.results.length, 0);

    await assert.rejects(
      execFileAsync(process.execPath, [probeScript, '--live'], { cwd: workdir, env: cleanEnv }),
      (err: unknown) => {
        const failed = err as { code?: number; stdout?: string };
        assert.equal(failed.code, 1);
        const liveSummary = JSON.parse(failed.stdout || '{}');
        assert.equal(liveSummary.status, 'BLOCKED');
        assert.equal(liveSummary.inferenceAttempts, 0);
        return true;
      },
    );
  } finally {
    await rm(workdir, { recursive: true, force: true });
  }
});
