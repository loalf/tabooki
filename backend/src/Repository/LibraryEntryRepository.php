<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Household;
use App\Entity\LibraryEntry;
use App\Entity\Recipe;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<LibraryEntry> */
final class LibraryEntryRepository extends ServiceEntityRepository
{
    /**
     * SQL condition for "recipe r is in the household's library", for raw queries that alias the
     * recipe table as r and bind the household's id as :household.
     */
    public const string IN_LIBRARY_SQL = "EXISTS (SELECT 1 FROM library_entry le WHERE le.recipe_id = r.id AND le.household_id = :household AND le.state = 'visible')";

    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, LibraryEntry::class);
    }

    /**
     * Gives each recipe the household's entry for it (or none), in one query, so reading what the
     * household made of a whole list of recipes doesn't query once per recipe.
     *
     * @param iterable<Recipe> $recipes
     */
    public function bind(Household $household, iterable $recipes): void
    {
        $byId = [];
        foreach ($recipes as $recipe) {
            $byId[$recipe->getId()->toRfc4122()] = $recipe;
        }
        if ([] === $byId) {
            return;
        }
        /** @var list<LibraryEntry> $entries */
        $entries = $this->createQueryBuilder('e')
            ->addSelect('s', 'p')
            ->leftJoin('e.subscription', 's')
            ->leftJoin('s.pack', 'p')
            ->where('e.household = :household')
            ->andWhere('e.recipe IN (:ids)')
            ->setParameter('household', $household->getId(), 'uuid')
            ->setParameter('ids', array_keys($byId))
            ->getQuery()
            ->getResult();
        $found = [];
        foreach ($entries as $entry) {
            $found[$entry->getRecipe()->getId()->toRfc4122()] = $entry;
        }
        foreach ($byId as $id => $recipe) {
            $recipe->bindEntry($household, $found[$id] ?? null);
        }
    }

    /** Whether the recipe shows in the household's library. */
    public function inLibrary(Household $household, Recipe $recipe): bool
    {
        return $recipe->entryFor($household)?->isVisible() ?? false;
    }
}
