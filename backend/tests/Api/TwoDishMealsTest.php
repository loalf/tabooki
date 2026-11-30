<?php

declare(strict_types=1);

namespace App\Tests\Api;

use ApiPlatform\Test\ApiTestCase;
use ApiPlatform\Test\Client;
use App\Entity\Recipe;
use App\Entity\RecipeIngredient;
use App\Entity\User;
use App\Enum\Course;
use App\Enum\FoodGroup;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/**
 * Meals of two dishes (docs/FEATURES.md 3.0 A): a main gets a side or a starter.
 *
 * @phpstan-type Dish array{id: string, title: string, course?: string|null, rating?: int|null}
 * @phpstan-type Entry array{id: string, date: string, slot: string, locked: bool, leftoverOfId?: string|null, recipe: Dish, side?: Dish|null, sideRating?: int|null, sideReasons?: list<array{code: string, value?: int}>}
 * @phpstan-type Plan array{id: string, entries: list<Entry>}
 */
final class TwoDishMealsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use SignsInUsers;

    protected static ?bool $alwaysBootKernel = false;

    private const string WEEK = '2026-11-23';

    private Client $client;
    private User $ana;

    protected function setUp(): void
    {
        self::mockTime('2026-11-22 12:00');
        $this->client = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->ana = $this->createUser('ana@example.com');
        $this->signIn($this->client, $this->ana);
    }

    public function testAMainGetsASecondDishAndSidesAreNeverPlannedAlone(): void
    {
        foreach (range(1, 4) as $i) {
            $this->recipe("Principal $i", Course::Main);
            $this->recipe("Guarnición $i", Course::Side);
            $this->recipe("Plato único $i", Course::Complete);
        }
        $this->recipe('Crema de calabaza', Course::Starter);
        $this->recipe('Receta sin leer', null);

        $plan = $this->createPlan(14);
        self::assertCount(14, $plan['entries']);
        $mains = 0;
        foreach ($plan['entries'] as $entry) {
            $course = $entry['recipe']['course'] ?? null;
            self::assertNotContains($course, ['side', 'starter'], 'a side or a starter is never a meal on its own');
            if ('main' === $course) {
                ++$mains;
                self::assertNotNull($entry['side'] ?? null, $entry['recipe']['title'].' gets a second dish');
                self::assertContains($entry['side']['course'] ?? null, ['side', 'starter']);
            } else {
                self::assertNull($entry['side'] ?? null, 'a whole meal has no second dish');
            }
        }
        self::assertGreaterThan(0, $mains);
    }

    public function testTheSecondDishCanBeSwappedTakenOffChosenAndRated(): void
    {
        $main = $this->recipe('Salmón al horno', Course::Main, [FoodGroup::Fish]);
        $sides = array_map(fn (string $title): Recipe => $this->recipe($title, Course::Side), ['Ensalada griega', 'Puré', 'Arroz blanco']);

        $plan = $this->createPlan(1);
        $entry = $plan['entries'][0];
        self::assertSame($main->getId()->toRfc4122(), $entry['recipe']['id']);
        $side = $entry['side']['id'] ?? null;
        self::assertNotNull($side);

        $swapped = $this->action($plan, 'swap-side', ['entry' => $entry['id']])['entries'][0];
        self::assertSame($entry['recipe']['id'], $swapped['recipe']['id'], 'the main stays');
        self::assertNotSame($side, $swapped['side']['id'] ?? null);

        $off = $this->action($plan, 'update', ['entry' => $entry['id'], 'side' => null])['entries'][0];
        self::assertNull($off['side'] ?? null, 'Sin ensalada');

        $chosen = $this->action($plan, 'update', ['entry' => $entry['id'], 'side' => $sides[1]->getId()->toRfc4122()])['entries'][0];
        self::assertSame('Puré', $chosen['side']['title'] ?? null);

        $rated = $this->action($plan, 'update', ['entry' => $entry['id'], 'rating' => 4, 'sideRating' => 5])['entries'][0];
        self::assertSame(5, $rated['sideRating'] ?? null);
        self::assertTrue($rated['locked'], 'eaten: regenerating keeps it');
        self::assertSame(5, $rated['side']['rating'] ?? null, 'rates the side recipe too');
        self::assertSame(4, $rated['recipe']['rating'] ?? null, 'each dish on its own');
    }

    public function testAWellRatedPairComesBack(): void
    {
        $main = $this->recipe('Salmón al horno', Course::Main);
        $greek = $this->recipe('Ensalada griega', Course::Side);
        foreach (range(1, 6) as $i) {
            $this->recipe("Guarnición $i", Course::Side);
        }
        // Last week: salmon with the greek salad, rated 5.
        $before = $this->createPlan(1, week: '2026-11-16');
        $this->action($before, 'update', ['entry' => $before['entries'][0]['id'], 'side' => $greek->getId()->toRfc4122(), 'sideRating' => 5]);

        $plan = $this->createPlan(1, week: '2026-11-30');
        self::assertSame($main->getId()->toRfc4122(), $plan['entries'][0]['recipe']['id']);
        $paired = 0;
        foreach (range(1, 40) as $_) {
            /** @var Plan $plan */
            $plan = $this->client->request('POST', '/api/meal-plans/'.$plan['id'].'/regenerate')->toArray();
            $entry = $plan['entries'][0];
            if ('Ensalada griega' === ($entry['side']['title'] ?? null)) {
                ++$paired;
                self::assertSame([['code' => 'paired', 'value' => 5]], $entry['sideReasons'] ?? null);
            }
        }
        // 4 times the weight of each of the 6 others: 40 % of the time (16 of 40), against 1 in 7 by
        // chance (6); 6 or fewer by bad luck happens about once in 2,500 runs.
        self::assertGreaterThan(6, $paired);
    }

    public function testLeftoversAndTheShoppingListBringBothDishes(): void
    {
        $this->recipe('Pollo asado', Course::Main, ingredients: ['chicken' => '1 pollo']);
        $this->recipe('Ensalada de pepino', Course::Side, ingredients: ['cucumber' => '2 pepinos']);

        $plan = $this->createPlan(3, leftovers: true);
        $entries = [];
        foreach ($plan['entries'] as $entry) {
            $entries[$entry['date'].' '.$entry['slot']] = $entry;
        }
        $dinner = $entries['2026-11-23 dinner'];
        $leftovers = $entries['2026-11-24 lunch'];
        self::assertSame($dinner['id'], $leftovers['leftoverOfId'] ?? null);
        self::assertSame($dinner['side']['id'] ?? null, $leftovers['side']['id'] ?? null, 'the leftovers are both dishes');

        /** @var array{items: list<array{key: string, uses: list<array{entry: string, dishes: list<string>}>}>} $list */
        $list = $this->client->request('GET', '/api/shopping-lists/'.self::WEEK)->toArray();
        $items = array_column($list['items'], null, 'key');
        self::assertArrayHasKey('chicken', $items);
        self::assertArrayHasKey('cucumber', $items);
        self::assertSame([$dinner['side']['id'] ?? null], $items['cucumber']['uses'][0]['dishes'], 'the side is the dish that needs it');
    }

    /** @return Plan */
    private function createPlan(int $meals, bool $leftovers = false, string $week = self::WEEK): array
    {
        $slots = [];
        foreach (range(0, 6) as $day) {
            foreach (['lunch', 'dinner'] as $slot) {
                $slots[] = ['date' => (new \DateTimeImmutable($week))->modify("+$day days")->format('Y-m-d'), 'slot' => $slot];
            }
        }

        /** @var Plan $plan */
        $plan = $this->client->request('POST', '/api/meal-plans', ['json' => ['weekStart' => $week, 'slots' => \array_slice($slots, 0, $meals), 'leftovers' => $leftovers]])->toArray();

        return $plan;
    }

    /**
     * @param Plan                 $plan
     * @param array<string, mixed> $body
     *
     * @return Plan
     */
    private function action(array $plan, string $action, array $body): array
    {
        /** @var Plan $result */
        $result = $this->client->request('POST', '/api/meal-plans/'.$plan['id'].'/entries/'.$action, ['json' => $body])->toArray();

        return $result;
    }

    /**
     * @param list<FoodGroup>       $groups
     * @param array<string, string> $ingredients raw lines by canonical key
     */
    private function recipe(string $title, ?Course $course, array $groups = [], array $ingredients = ['onion' => '1 cebolla']): Recipe
    {
        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $owner = $entityManager->find(User::class, $this->ana->getId());
        self::assertNotNull($owner);

        $recipe = new Recipe();
        $recipe->assignHousehold($owner->getHousehold());
        $recipe->setTitle($title);
        $recipe->setServings(4);
        $recipe->setCourse($course);
        $recipe->setFoodGroups($groups);
        $lines = [];
        foreach ($ingredients as $key => $line) {
            $ingredient = new RecipeIngredient();
            $ingredient->setRawText($line);
            $ingredient->setCanonicalKey($key);
            $ingredient->setQuantity(1);
            $lines[] = $ingredient;
        }
        $recipe->setIngredients($lines);
        $entityManager->persist($recipe);
        $entityManager->flush();

        return $recipe;
    }
}
