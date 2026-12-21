<?php
declare(strict_types=1);

function formatEmployeeName(string $name): string
{
    $name = trim(preg_replace('/[\s\p{Z}]+/u', ' ', $name));
    return preg_replace_callback('/[\p{L}\p{M}]+/u', static function ($match) {
        $word = $match[0];
        $upper = mb_strtoupper($word, 'UTF-8');
        if (in_array($upper, ['II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX'], true)) return $upper;
        if (preg_match('/^\p{Lu}\p{Ll}+(?:\p{Lu}\p{Ll}+)+$/u', $word)) return $word;
        return mb_convert_case($word, MB_CASE_TITLE_SIMPLE, 'UTF-8');
    }, $name);
}
