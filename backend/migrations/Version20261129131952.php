<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261129131952 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Two-dish meals: what a recipe is in a meal (course), and a meal\'s second dish with its rating and reasons.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE meal_plan_entry ADD side_rating SMALLINT DEFAULT NULL');
        $this->addSql('ALTER TABLE meal_plan_entry ADD side_reasons JSONB DEFAULT \'[]\' NOT NULL');
        $this->addSql('ALTER TABLE meal_plan_entry ADD side_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE meal_plan_entry ADD CONSTRAINT FK_EFEB6E06965D81C4 FOREIGN KEY (side_id) REFERENCES recipe (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE INDEX IDX_EFEB6E06965D81C4 ON meal_plan_entry (side_id)');
        $this->addSql('ALTER TABLE recipe ADD course VARCHAR(10) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE meal_plan_entry DROP CONSTRAINT FK_EFEB6E06965D81C4');
        $this->addSql('DROP INDEX IDX_EFEB6E06965D81C4');
        $this->addSql('ALTER TABLE meal_plan_entry DROP side_rating');
        $this->addSql('ALTER TABLE meal_plan_entry DROP side_reasons');
        $this->addSql('ALTER TABLE meal_plan_entry DROP side_id');
        $this->addSql('ALTER TABLE recipe DROP course');
    }
}
