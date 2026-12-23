<?php

namespace App\Services;

use RuntimeException;

final class SocialMediaChartCatalog
{
    private ?array $manifest = null;

    public function findChart(string $name): ?array
    {
        foreach ($this->charts() as $chart) {
            if (($chart['name'] ?? null) === $name) {
                return $chart;
            }
        }

        return null;
    }

    public function charts(): array
    {
        return $this->manifest()['charts'];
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
