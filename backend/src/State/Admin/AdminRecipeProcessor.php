<?php

declare(strict_types=1);

namespace App\State\Admin;

use ApiPlatform\Metadata\DeleteOperationInterface;
use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\ApiResource\Admin\AdminRecipe;
use App\Library\RecipeChanges;
use App\Library\RecipeFields;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * An admin's edits to a pack recipe: applied now while no household has it, kept for the next
 * publish once one may (see AdminRecipe).
 *
 * @implements ProcessorInterface<mixed, AdminRecipe|null>
 */
final readonly class AdminRecipeProcessor implements ProcessorInterface
{
    public function __construct(
        private AdminRecipeProvider $provider,
        private RecipeFields $fields,
        private RecipeChanges $changes,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): ?AdminRecipe
    {
        $packRecipe = $this->provider->packRecipe($uriVariables['id'] ?? null);
        $recipe = $packRecipe->recipe();
        \assert(null !== $recipe);
        if ($operation instanceof DeleteOperationInterface) {
            $packRecipe->discardCorrections();
            $this->entityManager->flush();

            return null;
        }

        $request = $context['request'] ?? null;
        try {
            $fields = $request instanceof Request ? $request->toArray() : [];
        } catch (\Throwable) {
            throw new BadRequestHttpException('Send the fields as a JSON object.');
        }
        $fields = RecipeFields::editable($fields);
        if ('retired' === $packRecipe->state()) {
            throw new ConflictHttpException('This recipe has left the pack.');
        }
        if ($packRecipe->isPublished()) {
            $this->fields->check($recipe, [...($packRecipe->getCorrections() ?? []), ...$fields]);
            $packRecipe->correct($fields);
            $this->entityManager->flush();
        } else {
            $this->fields->apply($recipe, $fields);
            $this->entityManager->flush();
            $this->changes->saved($recipe);
        }

        return $this->provider->view($packRecipe);
    }
}
