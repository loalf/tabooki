<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\ExtractionRun;
use App\Entity\Recipe;
use App\Enum\Course;
use App\Llm\Content;
use App\Llm\LlmClient;
use App\Llm\LlmException;
use App\Llm\Pricing;
use App\Llm\Prompt;
use App\Planning\RecipeAnnotator;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Says what each recipe saved before courses existed is in a meal (whole, main, side, starter),
 * a household's recipes 40 at a time in one call to the text model, from their titles and
 * ingredients: much cheaper than reading each recipe's facts again. New and edited recipes get
 * theirs when their facts are read (RecipeAnnotator). Logged as step "annotate" for the costs page.
 */
#[AsCommand(name: 'app:courses', description: 'Say what each recipe without one is in a meal (whole, main, side, starter)')]
final readonly class CoursesCommand
{
    private const int BATCH = 40;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private LlmClient $llm,
        private Pricing $pricing,
        #[Autowire('%env(BEDROCK_TEXT_MODEL)%')]
        private string $model,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Option(description: 'Count them without calling the model')] bool $dryRun = false,
    ): int {
        /** @var list<Recipe> $recipes */
        $recipes = $this->entityManager->createQueryBuilder()
            ->select('r', 'i')->from(Recipe::class, 'r')->leftJoin('r.ingredients', 'i')
            ->where('r.course IS NULL')
            ->orderBy('r.createdAt', 'ASC')
            ->getQuery()->getResult();
        $recipes = array_values(array_filter($recipes, static fn (Recipe $r): bool => !\in_array('course', $r->getFactsEdited(), true) && '' !== trim($r->getTitle())));
        if ($dryRun || [] === $recipes) {
            $io->success(\sprintf('%d recipe(s) without a course.', \count($recipes)));

            return Command::SUCCESS;
        }

        $byHousehold = [];
        foreach ($recipes as $recipe) {
            $byHousehold[$recipe->getHousehold()->getId()->toRfc4122()][] = $recipe;
        }
        $done = 0;
        $failed = 0;
        foreach ($byHousehold as $list) {
            foreach (array_chunk($list, self::BATCH) as $batch) {
                $started = hrtime(true);
                try {
                    [$courses, $completion] = $this->classify($batch);
                } catch (LlmException $e) {
                    $io->warning($e->getMessage());
                    $failed += \count($batch);
                    $this->entityManager->persist(new ExtractionRun($batch[0]->getHousehold(), null, 'annotate', 'bedrock', $this->model, 0, 0, null, false, $e->getMessage(), (int) ((hrtime(true) - $started) / 1_000_000)));
                    continue;
                }
                foreach ($batch as $n => $recipe) {
                    if (isset($courses[$n])) {
                        $recipe->fillInCourse($courses[$n]);
                        $io->writeln(\sprintf('%-9s %s', $courses[$n]->value, $recipe->getTitle()));
                        ++$done;
                    } else {
                        ++$failed;
                    }
                }
                $this->entityManager->persist(new ExtractionRun(
                    $batch[0]->getHousehold(), null, 'annotate', 'bedrock', $completion->model, $completion->inputTokens, $completion->outputTokens,
                    $this->pricing->cost($completion->model, $completion->inputTokens, $completion->outputTokens), true, null, (int) ((hrtime(true) - $started) / 1_000_000),
                ));
                $this->entityManager->flush();
            }
        }
        $this->entityManager->flush();
        $io->success(\sprintf('%d recipe(s) got a course%s.', $done, $failed > 0 ? ", {$failed} didn't" : ''));

        return 0 === $failed ? Command::SUCCESS : Command::FAILURE;
    }

    /**
     * @param list<Recipe> $batch
     *
     * @return array{array<int, Course>, \App\Llm\Completion} the course of each recipe by its position in the batch
     */
    private function classify(array $batch): array
    {
        $lines = [];
        foreach ($batch as $n => $recipe) {
            $ingredients = array_map(static fn ($i): string => $i->getName() ?? $i->getRawText(), \array_slice($recipe->getIngredients(), 0, 15));
            $lines[] = ($n + 1).'. '.$recipe->getTitle().' — '.implode(', ', $ingredients);
        }
        // The same wording the annotator uses for new recipes.
        $rule = (string) preg_replace('/^.*?(- course, .*?)\n.*$/s', '$1', RecipeAnnotator::instructions());
        $completion = $this->llm->complete(new Prompt(
            model: $this->model,
            system: "You help a household in Spain plan its weekly meals from its own recipes. For each numbered recipe (title — ingredients), say:\n".$rule."\nAnswer by calling the save_courses tool once, with every recipe.",
            content: [Content::text(implode("\n", $lines))],
            toolName: 'save_courses',
            toolDescription: 'Save what each recipe is in a meal.',
            toolSchema: [
                'type' => 'object',
                'additionalProperties' => false,
                'required' => ['recipes'],
                'properties' => [
                    'recipes' => [
                        'type' => 'array',
                        'items' => [
                            'type' => 'object',
                            'additionalProperties' => false,
                            'required' => ['number', 'course'],
                            'properties' => [
                                'number' => ['type' => 'integer'],
                                'course' => ['type' => 'string', 'enum' => array_map(static fn (Course $c): string => $c->value, Course::cases())],
                            ],
                        ],
                    ],
                ],
            ],
            maxTokens: 3000,
            thinking: false,
        ));

        $courses = [];
        $answer = $completion->toolInput['recipes'] ?? [];
        foreach (\is_array($answer) ? $answer : [] as $item) {
            $n = \is_array($item) ? ($item['number'] ?? null) : null;
            $course = \is_array($item) && \is_string($item['course'] ?? null) ? Course::tryFrom($item['course']) : null;
            if (\is_int($n) && $n >= 1 && $n <= \count($batch) && null !== $course) {
                $courses[$n - 1] = $course;
            }
        }

        return [$courses, $completion];
    }
}
