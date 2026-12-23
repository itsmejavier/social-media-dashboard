<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class ImportSocialMedia extends Command
{
    protected $signature = 'social:import {path}';
    protected $description = 'Import CSV bersih ke social_media_records';

    public function handle(): int
    {
        $path = $this->argument('path');
        if (!is_file($path)) {
            $this->error("File tidak ditemukan: $path");
            return self::FAILURE;
        }

        $file = fopen($path, 'r');
        $header = fgetcsv($file, null, ',', '"', '');
        $header[0] = preg_replace('/^\xEF\xBB\xBF/', '', $header[0]);
        $columns = array_map('strtolower', $header);
        $booleans = [
            'late_night_usage',
            'perceived_stress_score_is_missing',
            'academic_performance_gpa_is_missing',
        ];

        $rows = [];
        while (($line = fgetcsv($file, null, ',', '"', '')) !== false) {
            $row = array_combine($columns, $line);
            foreach ($row as $key => $value) {
                if ($value === '') {
                    $row[$key] = null;
                } elseif (in_array($key, $booleans)) {
                    $row[$key] = $value === 'True';
                }
            }
            $rows[] = $row;
        }
        fclose($file);

        DB::transaction(function () use ($rows) {
            DB::table('social_media_records')->delete();
            foreach (array_chunk($rows, 500) as $chunk) {
                DB::table('social_media_records')->insert($chunk);
            }
        });

        $this->info('Berhasil import ' . count($rows) . ' baris.');
        return self::SUCCESS;
    }
}