<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261204083927 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Library entries: what a household made of each recipe in its library (favourite, rating, wanted next, notes judgement) moves off the recipe, so pack recipes can be shared. Every recipe gets its owner\'s entry.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE library_entry (id UUID NOT NULL, state VARCHAR(10) DEFAULT \'visible\' NOT NULL, favorite BOOLEAN DEFAULT false NOT NULL, rating SMALLINT DEFAULT NULL, plan_next BOOLEAN DEFAULT false NOT NULL, note TEXT DEFAULT NULL, notes_judgement JSONB DEFAULT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, origin VARCHAR(10) NOT NULL, household_id UUID NOT NULL, recipe_id UUID NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE INDEX library_entry_recipe ON library_entry (recipe_id)');
        $this->addSql('CREATE UNIQUE INDEX library_entry_household_recipe ON library_entry (household_id, recipe_id)');
        $this->addSql('CREATE INDEX IDX_18844F5FE79FF843 ON library_entry (household_id)');
        $this->addSql('ALTER TABLE library_entry ADD CONSTRAINT FK_18844F5FE79FF843 FOREIGN KEY (household_id) REFERENCES household (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE library_entry ADD CONSTRAINT FK_18844F5F59D8A214 FOREIGN KEY (recipe_id) REFERENCES recipe (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql("INSERT INTO library_entry (id, household_id, recipe_id, origin, state, favorite, rating, plan_next, notes_judgement, created_at)
            SELECT gen_random_uuid(), household_id, id, 'own', 'visible', favorite, rating, plan_next, notes_judgement, created_at FROM recipe");
        $this->addSql('ALTER TABLE recipe DROP favorite');
        $this->addSql('ALTER TABLE recipe DROP rating');
        $this->addSql('ALTER TABLE recipe DROP plan_next');
        $this->addSql('ALTER TABLE recipe DROP notes_judgement');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE recipe ADD favorite BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('ALTER TABLE recipe ADD rating SMALLINT DEFAULT NULL');
        $this->addSql('ALTER TABLE recipe ADD plan_next BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('ALTER TABLE recipe ADD notes_judgement JSONB DEFAULT NULL');
        $this->addSql('UPDATE recipe r SET favorite = e.favorite, rating = e.rating, plan_next = e.plan_next, notes_judgement = e.notes_judgement
            FROM library_entry e WHERE e.recipe_id = r.id AND e.household_id = r.household_id');
        $this->addSql('ALTER TABLE library_entry DROP CONSTRAINT FK_18844F5FE79FF843');
        $this->addSql('ALTER TABLE library_entry DROP CONSTRAINT FK_18844F5F59D8A214');
        $this->addSql('DROP TABLE library_entry');
    }
}
