<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Dto\MealPlanChoiceInput;
use App\Entity\MealPlan;
use App\Entity\MealPlanEntry;
use App\Entity\Recipe;
use App\Enum\Course;
use App\Enum\MealType;
use App\Planning\Planner;
use App\Repository\LibraryEntryRepository;
use App\Repository\MealPlanRepository;
use App\Security\CurrentHousehold;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;
use Symfony\Component\Uid\Uuid;

/**
 * "Añadir al menú" on a day: the recipe goes on that meal, replacing what was there. A side or a
 * starter put on a meal whose dish is a main goes with it instead. A week not planned yet gets
 * its plan now, not proposed, with the meal locked: planning the week fills the rest around it.
 *
 * @implements ProcessorInterface<MealPlanChoiceInput, MealPlan>
 */
final readonly class ChooseMealProcessor implements ProcessorInterface
{
    public function __construct(
        private CurrentHousehold $current,
        private MealPlanRepository $plans,
        private Planner $planner,
        private EntityManagerInterface $entityManager,
        private LibraryEntryRepository $library,
    ) {
    }

    /** @param MealPlanChoiceInput $data */
    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): MealPlan
    {
        $household = $this->current->household();
        $date = CreateMealPlanProcessor::date($data->date);
        $slot = MealType::from($data->slot);
        $recipe = $this->entityManager->find(Recipe::class, Uuid::fromString($data->recipe));
        if (null === $recipe || !$this->library->inLibrary($household, $recipe)) {
            throw new UnprocessableEntityHttpException('That recipe is not in your library.');
        }

        $plan = $this->plans->findForWeek($household, $date);
        if (null === $plan) {
            $plan = new MealPlan($household, $date);
            $this->entityManager->persist($plan);
        }
        $entry = $plan->entryAt($date, $slot);
        if (null === $entry) {
            $entry = new MealPlanEntry($plan, $date, $slot, $household->getDefaultServings());
            $plan->addEntry($entry);
        }

        if (true === $recipe->getCourse()?->isAccompaniment() && Course::Main === $entry->getRecipe()?->getCourse()) {
            $this->planner->chooseSide($plan, $entry, $recipe);
        } else {
            $this->planner->choose($plan, $entry, $recipe);
        }
        if (!$plan->isProposed()) {
            $entry->setLocked(true);
        }
        $this->entityManager->flush();

        return $plan;
    }
}
