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
        $charts = $catalog->rowCharts();
        if (count($charts) !== 13) {
            $this->error('Manifest harus menyediakan tepat 13 chart berbasis baris; ditemukan '.count($charts).'.');

            return self::FAILURE;
        }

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
                        $this->error("FAIL {$comparison}/26 {$name}/{$condition}: {$difference}");
                    } else {
                        $this->line("OK   {$comparison}/26 {$name}/{$condition}");
                    }
                } catch (\Throwable $exception) {
                    $failures++;
                    $this->error("FAIL {$comparison}/26 {$name}/{$condition}: {$exception->getMessage()}");
                }
            }
        }

        if ($failures > 0) {
            $this->error("Gagal: {$failures} dari {$comparison} perbandingan.");

            return self::FAILURE;
        }

        $this->info("Lulus: {$comparison} perbandingan chart-data dan meta; query hanya baca.");

        return self::SUCCESS;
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
