<?php

declare(strict_types=1);

namespace App\Library\Bundle;

use App\Entity\Pack;

/** What importing a bundle did to a pack. Nothing of it reaches households before the next publish. */
final class ImportResult
{
    /** New recipes, ready or waiting for a look. */
    public int $added = 0;

    /** Unpublished recipes replaced with the bundle's. */
    public int $updated = 0;

    /** Published recipes that differ from the bundle: the difference waits as fixes. */
    public int $corrected = 0;

    /** Published recipes the bundle doesn't have: they retire with the next publish. */
    public int $retiring = 0;

    /** Recipes the bundle has as they are already. */
    public int $unchanged = 0;

    /** Links being extracted now (the bundle had only the link). */
    public int $extracting = 0;

    /** Unpublished recipes the bundle doesn't have: left in the pack. */
    public int $kept = 0;

    /** @var list<array{url: string, reason: string}> recipes of the bundle that weren't imported */
    public array $skipped = [];

    /** @var list<array{url: string, pack: string}> links other packs have too: households with both see the recipe twice */
    public array $inOtherPacks = [];

    public function __construct(public readonly Pack $pack)
    {
    }

    public function summary(): string
    {
        $parts = [];
        foreach (['added' => 'added', 'updated' => 'replaced', 'corrected' => 'with fixes waiting', 'retiring' => 'retiring', 'unchanged' => 'unchanged', 'extracting' => 'extracting', 'kept' => 'kept (not in the file)'] as $field => $label) {
            if ($this->{$field} > 0) {
                $parts[] = $this->{$field}.' '.$label;
            }
        }

        return [] === $parts ? 'Nothing to import.' : implode(', ', $parts).'.';
    }
}
