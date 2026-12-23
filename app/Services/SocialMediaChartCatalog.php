<?php

namespace App\Services;

use RuntimeException;

final class SocialMediaChartCatalog
{
    private const EXCLUDED_CHARTS = [
        'daily_usage_to_gender_and_device',
        'corr_chart',
    ];

    private ?array $manifest = null;

    public function findRowChart(string $name): ?array
    {
        foreach ($this->rowCharts() as $chart) {
            if (($chart['name'] ?? null) === $name) {
                return $chart;
            }
        }

        return null;
    }

    public function rowCharts(): array
    {
        return array_values(array_filter(
            $this->manifest()['charts'],
            static fn (array $chart): bool => !in_array($chart['name'] ?? null, self::EXCLUDED_CHARTS, true)
        ));
    }

    public function manifest(): array
    {
        if ($this->manifest !== null) {
            return $this->manifest;
        }

        $path = resource_path('social-media/manifest.json');
        if (!is_file($path)) {
            throw new RuntimeException("Manifest chart tidak ditemukan: {$path}");
        }

        $manifest = json_decode(file_get_contents($path), true, flags: JSON_THROW_ON_ERROR);
        if (!is_array($manifest) || !isset($manifest['charts']) || !is_array($manifest['charts'])) {
            throw new RuntimeException("Format manifest chart tidak valid: {$path}");
        }

        return $this->manifest = $manifest;
    }
}
