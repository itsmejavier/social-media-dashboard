<?php

namespace App\Console\Commands;

use App\Services\SocialMediaChartCatalog;
use Illuminate\Console\Command;
use Illuminate\Http\Request;
use JsonException;
use RuntimeException;

class SocialVerify extends Command
{
    protected $signature = 'social:verify {--export-path= : Direktori export Marimo yang berisi data dan meta}';

    protected $description = 'Bandingkan endpoint chart dengan artefak export Marimo tanpa menulis ke database';

    public function handle(SocialMediaChartCatalog $catalog): int
    {
        $exportRoot = $this->option('export-path')
            ?: 'D:/marimo/Impact of Social Media on Life/export';
        $conditions = [
            'full' => [],
            'tiktok_age_18_20' => [
                'platform' => ['TikTok'],
                'age_group' => ['18-20'],
            ],
        ];
        $charts = $catalog->charts();
        if (count($charts) !== 15) {
            $this->error('Manifest harus menyediakan tepat 15 chart; ditemukan '.count($charts).'.');

            return self::FAILURE;
        }

        $expectedComparisons = count($charts) * count($conditions);
        $comparison = 0;
        $failures = 0;
        foreach ($charts as $chart) {
            $name = $chart['name'];
            foreach ($conditions as $condition => $filters) {
                $comparison++;
                try {
                    $request = Request::create("/api/social-media/charts/{$name}", 'GET', $filters);
                    $request->headers->set('Accept', 'application/json');
                    app()->instance('request', $request);
                    $response = app('router')->dispatch($request);
                    if ($response->getStatusCode() !== 200) {
                        throw new RuntimeException('HTTP '.$response->getStatusCode().' dari endpoint.');
                    }

                    $actual = json_decode($response->getContent(), true, flags: JSON_THROW_ON_ERROR);
                    $expectedData = $this->readReference($exportRoot.'/'.$chart['data_files'][$condition]);
                    $expectedMeta = $this->readReference($exportRoot.'/'.$chart['meta_files'][$condition]);
                    $difference = $this->firstDifference($actual['data'] ?? null, $expectedData, 'data');
                    $difference ??= $this->firstDifference($actual['meta'] ?? null, $expectedMeta, 'meta');

                    if ($difference !== null) {
                        $failures++;
                        $this->error("FAIL {$comparison}/{$expectedComparisons} {$name}/{$condition}: {$difference}");
                    } else {
                        $this->line("OK   {$comparison}/{$expectedComparisons} {$name}/{$condition}");
                    }
                } catch (\Throwable $exception) {
                    $failures++;
                    $this->error("FAIL {$comparison}/{$expectedComparisons} {$name}/{$condition}: {$exception->getMessage()}");
                }
            }
        }

        $emptyFailures = $this->verifyEmptyFilter($charts);
        $failures += $emptyFailures;

        if ($failures > 0) {
            $this->error("Gagal: {$failures} masalah; {$comparison}/{$expectedComparisons} perbandingan referensi chart.");

            return self::FAILURE;
        }

        $this->info("Lulus: {$comparison} perbandingan chart-data dan meta, serta 16 uji filter hasil kosong; query hanya baca.");

        return self::SUCCESS;
    }

    private function verifyEmptyFilter(array $charts): int
    {
        $filters = [
            'platform' => ['TikTok'],
            'age_group' => ['18-20'],
            'gender' => ['Non-Binary'],
            'device_type' => ['Tablet'],
        ];
        $failures = 0;

        foreach ($charts as $chart) {
            $name = $chart['name'];
            try {
                $request = Request::create("/api/social-media/charts/{$name}", 'GET', $filters);
                $request->headers->set('Accept', 'application/json');
                app()->instance('request', $request);
                $response = app('router')->dispatch($request);
                if ($response->getStatusCode() !== 200) {
                    throw new RuntimeException('HTTP '.$response->getStatusCode().' dari endpoint.');
                }

                $actual = json_decode($response->getContent(), true, flags: JSON_THROW_ON_ERROR);
                if (($actual['meta']['n_total'] ?? null) !== 0) {
                    throw new RuntimeException('meta.n_total bukan nol.');
                }

                $expectedRows = match ($name) {
                    'daily_usage_to_gender_and_device' => 12,
                    'corr_chart' => 64,
                    default => 0,
                };
                if (count($actual['data']['rows'] ?? []) !== $expectedRows) {
                    throw new RuntimeException("Jumlah row kosong tidak sesuai; diharapkan {$expectedRows}.");
                }
                if ($name === 'daily_usage_to_gender_and_device') {
                    foreach ($actual['data']['rows'] as $row) {
                        if ($row['Mean_Daily_Usage_Hours'] !== null || $row['CI_Lower'] !== null || $row['CI_Upper'] !== null || $row['Group_N'] !== 0) {
                            throw new RuntimeException('Ringkasan gender/device kosong berisi statistik bukan-null.');
                        }
                    }
                } elseif ($name === 'corr_chart') {
                    foreach ($actual['data']['rows'] as $row) {
                        if ($row['r'] !== null || $row['pairwise_n'] !== 0 || $row['label'] !== 'n/a') {
                            throw new RuntimeException('Matriks korelasi kosong tidak berisi null/nol/n/a.');
                        }
                    }
                }

                $this->line("EMPTY OK {$name}");
            } catch (\Throwable $exception) {
                $failures++;
                $this->error("EMPTY FAIL {$name}: {$exception->getMessage()}");
            }
        }

        try {
            $request = Request::create('/api/social-media/kpi', 'GET', $filters);
            $request->headers->set('Accept', 'application/json');
            app()->instance('request', $request);
            $response = app('router')->dispatch($request);
            if ($response->getStatusCode() !== 200) {
                throw new RuntimeException('HTTP '.$response->getStatusCode().' dari endpoint KPI.');
            }

            $actual = json_decode($response->getContent(), true, flags: JSON_THROW_ON_ERROR);
            $kpi = $actual['kpi'] ?? null;
            if (!is_array($kpi) || ($kpi['records'] ?? null) !== 0) {
                throw new RuntimeException('KPI records bukan nol.');
            }
            foreach (['daily_usage', 'sleep_duration', 'mental_health', 'stress', 'gpa'] as $metric) {
                if (($kpi[$metric]['mean'] ?? null) !== null) {
                    throw new RuntimeException("KPI {$metric}.mean seharusnya null.");
                }
            }
            if (($kpi['daily_usage']['median'] ?? null) !== null
                || ($kpi['beneficial_pct'] ?? null) !== null
                || ($kpi['neutral_pct'] ?? null) !== null
                || ($kpi['negative_pct'] ?? null) !== null) {
                throw new RuntimeException('KPI kosong mengandung statistik atau proporsi bukan-null.');
            }

            $this->line('EMPTY OK kpi');
        } catch (\Throwable $exception) {
            $failures++;
            $this->error('EMPTY FAIL kpi: '.$exception->getMessage());
        }

        return $failures;
    }

    private function readReference(string $path): array
    {
        if (!is_file($path)) {
            throw new RuntimeException("File referensi tidak ditemukan: {$path}");
        }

        try {
            $value = json_decode(file_get_contents($path), true, flags: JSON_THROW_ON_ERROR);
        } catch (JsonException $exception) {
            throw new RuntimeException("JSON referensi tidak valid: {$path}", previous: $exception);
        }

        if (!is_array($value)) {
            throw new RuntimeException("Bentuk JSON referensi tidak valid: {$path}");
        }

        return $value;
    }

    private function firstDifference(mixed $actual, mixed $expected, string $path): ?string
    {
        if (is_int($expected) || is_float($expected)) {
            if (!is_int($actual) && !is_float($actual)) {
                return "{$path}: tipe nilai berbeda (diharapkan numerik, aktual ".get_debug_type($actual).').';
            }
            if (is_int($expected) !== is_int($actual)) {
                return "{$path}: tipe integer/float berbeda (diharapkan ".get_debug_type($expected).', aktual '.get_debug_type($actual).').';
            }
            if (abs((float) $actual - (float) $expected) > 1e-9) {
                return "{$path}: nilai {$actual} != {$expected} (toleransi 1e-9).";
            }

            return null;
        }

        if (is_array($expected)) {
            if (!is_array($actual)) {
                return "{$path}: tipe nilai berbeda (diharapkan array/object, aktual ".get_debug_type($actual).').';
            }
            if (array_is_list($expected) !== array_is_list($actual)) {
                return "{$path}: bentuk list/object berbeda.";
            }
            if (array_is_list($expected)) {
                if (count($actual) !== count($expected)) {
                    return "{$path}: panjang list ".count($actual).' != '.count($expected).'.';
                }
                foreach ($expected as $index => $value) {
                    $difference = $this->firstDifference($actual[$index], $value, "{$path}[{$index}]");
                    if ($difference !== null) {
                        return $difference;
                    }
                }

                return null;
            }

            $actualKeys = array_keys($actual);
            $expectedKeys = array_keys($expected);
            sort($actualKeys, SORT_STRING);
            sort($expectedKeys, SORT_STRING);
            if ($actualKeys !== $expectedKeys) {
                return "{$path}: kunci object tidak cocok.";
            }
            foreach ($expected as $key => $value) {
                $difference = $this->firstDifference($actual[$key], $value, "{$path}.{$key}");
                if ($difference !== null) {
                    return $difference;
                }
            }

            return null;
        }

        if (get_debug_type($actual) !== get_debug_type($expected) || $actual !== $expected) {
            return "{$path}: nilai aktual ".var_export($actual, true).' berbeda dari referensi '.var_export($expected, true).'.';
        }

        return null;
    }
}
