<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Dto\PackReportInput;
use App\Dto\RecipeLibraryInput;
use App\Entity\PackReport;
use App\Entity\Recipe;
use App\Enum\LibraryOrigin;
use App\Enum\ReportKind;
use App\Library\Packs;
use App\Security\CurrentHousehold;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;
use Symfony\Component\Uid\Uuid;

/**
 * What a household can do with a recipe that came with a pack, besides planning, rating and
 * favouriting it: hide it (or bring it back), or say what is wrong with it.
 *
 * @implements ProcessorInterface<RecipeLibraryInput|PackReportInput, null>
 */
final readonly class PackRecipeProcessor implements ProcessorInterface
{
    public function __construct(
        private CurrentHousehold $current,
        private Packs $packs,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): null
    {
        $household = $this->current->household();
        $id = $uriVariables['id'] ?? null;
        $id = $id instanceof \Stringable ? (string) $id : $id;
        $recipe = \is_string($id) && Uuid::isValid($id) ? $this->entityManager->find(Recipe::class, Uuid::fromString($id)) : null;
        $entry = $recipe?->entryFor($household);
        if (null === $recipe || null === $entry) {
            throw new NotFoundHttpException('Not Found');
        }
        $pack = $entry->getSubscription()?->getPack();
        if (LibraryOrigin::Pack !== $entry->getOrigin() || null === $pack) {
            throw new UnprocessableEntityHttpException('This recipe is yours, not from a pack: edit or delete it instead.');
        }

        if ($data instanceof RecipeLibraryInput) {
            $data->hidden ? $this->packs->hide($household, $recipe) : $this->packs->show($household, $recipe);

            return null;
        }
        $text = null === $data->text ? null : trim($data->text);
        $this->entityManager->persist(new PackReport($pack, $recipe, $household, $this->current->user(), ReportKind::from($data->kind), '' === $text ? null : $text));
        $this->entityManager->flush();

        return null;
    }
}
