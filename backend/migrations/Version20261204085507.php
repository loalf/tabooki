<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261204085507 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Recipe packs: packs (each with a household of its own), their recipes, the households that added them, and reports of mistakes in them.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE pack (id UUID NOT NULL, description VARCHAR(300) DEFAULT \'\' NOT NULL, cover_path VARCHAR(255) DEFAULT NULL, position SMALLINT DEFAULT 0 NOT NULL, status VARCHAR(10) DEFAULT \'draft\' NOT NULL, published_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, title VARCHAR(100) NOT NULL, language VARCHAR(2) NOT NULL, household_id UUID NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_97DE5E23E79FF843 ON pack (household_id)');
        $this->addSql('CREATE INDEX pack_status_position ON pack (status, position)');
        $this->addSql('CREATE TABLE pack_recipe (id UUID NOT NULL, status VARCHAR(10) DEFAULT \'draft\' NOT NULL, retire_on_publish BOOLEAN DEFAULT false NOT NULL, position SMALLINT DEFAULT 0 NOT NULL, published_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, retired_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, recipe_id UUID DEFAULT NULL, pack_id UUID NOT NULL, source_id UUID NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE UNIQUE INDEX pack_recipe_source ON pack_recipe (source_id)');
        $this->addSql('CREATE INDEX IDX_FD38041759D8A214 ON pack_recipe (recipe_id)');
        $this->addSql('CREATE INDEX IDX_FD3804171919B217 ON pack_recipe (pack_id)');
        $this->addSql('CREATE TABLE pack_report (id UUID NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, resolved_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, kind VARCHAR(12) NOT NULL, text TEXT DEFAULT NULL, pack_id UUID NOT NULL, recipe_id UUID NOT NULL, household_id UUID NOT NULL, user_id UUID DEFAULT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE INDEX pack_report_open ON pack_report (resolved_at, created_at)');
        $this->addSql('CREATE INDEX IDX_E39FC2A41919B217 ON pack_report (pack_id)');
        $this->addSql('CREATE INDEX IDX_E39FC2A459D8A214 ON pack_report (recipe_id)');
        $this->addSql('CREATE INDEX IDX_E39FC2A4E79FF843 ON pack_report (household_id)');
        $this->addSql('CREATE INDEX IDX_E39FC2A4A76ED395 ON pack_report (user_id)');
        $this->addSql('CREATE TABLE pack_subscription (id UUID NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, household_id UUID NOT NULL, pack_id UUID NOT NULL, added_by_id UUID DEFAULT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE UNIQUE INDEX pack_subscription_household_pack ON pack_subscription (household_id, pack_id)');
        $this->addSql('CREATE INDEX IDX_5C3DF87EE79FF843 ON pack_subscription (household_id)');
        $this->addSql('CREATE INDEX IDX_5C3DF87E1919B217 ON pack_subscription (pack_id)');
        $this->addSql('CREATE INDEX IDX_5C3DF87E55B127A4 ON pack_subscription (added_by_id)');
        $this->addSql('ALTER TABLE pack ADD CONSTRAINT FK_97DE5E23E79FF843 FOREIGN KEY (household_id) REFERENCES household (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE pack_recipe ADD CONSTRAINT FK_FD38041759D8A214 FOREIGN KEY (recipe_id) REFERENCES recipe (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE pack_recipe ADD CONSTRAINT FK_FD3804171919B217 FOREIGN KEY (pack_id) REFERENCES pack (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE pack_recipe ADD CONSTRAINT FK_FD380417953C1C61 FOREIGN KEY (source_id) REFERENCES source (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE pack_report ADD CONSTRAINT FK_E39FC2A41919B217 FOREIGN KEY (pack_id) REFERENCES pack (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE pack_report ADD CONSTRAINT FK_E39FC2A459D8A214 FOREIGN KEY (recipe_id) REFERENCES recipe (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE pack_report ADD CONSTRAINT FK_E39FC2A4E79FF843 FOREIGN KEY (household_id) REFERENCES household (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE pack_report ADD CONSTRAINT FK_E39FC2A4A76ED395 FOREIGN KEY (user_id) REFERENCES "user" (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE pack_subscription ADD CONSTRAINT FK_5C3DF87EE79FF843 FOREIGN KEY (household_id) REFERENCES household (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE pack_subscription ADD CONSTRAINT FK_5C3DF87E1919B217 FOREIGN KEY (pack_id) REFERENCES pack (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE pack_subscription ADD CONSTRAINT FK_5C3DF87E55B127A4 FOREIGN KEY (added_by_id) REFERENCES "user" (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE household ADD kind VARCHAR(10) DEFAULT \'household\' NOT NULL');
        $this->addSql('ALTER TABLE household ADD packs_offered_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE library_entry ADD subscription_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE library_entry ADD CONSTRAINT FK_18844F5F9A1887DC FOREIGN KEY (subscription_id) REFERENCES pack_subscription (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('CREATE INDEX IDX_18844F5F9A1887DC ON library_entry (subscription_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE pack DROP CONSTRAINT FK_97DE5E23E79FF843');
        $this->addSql('ALTER TABLE pack_recipe DROP CONSTRAINT FK_FD38041759D8A214');
        $this->addSql('ALTER TABLE pack_recipe DROP CONSTRAINT FK_FD3804171919B217');
        $this->addSql('ALTER TABLE pack_recipe DROP CONSTRAINT FK_FD380417953C1C61');
        $this->addSql('ALTER TABLE pack_report DROP CONSTRAINT FK_E39FC2A41919B217');
        $this->addSql('ALTER TABLE pack_report DROP CONSTRAINT FK_E39FC2A459D8A214');
        $this->addSql('ALTER TABLE pack_report DROP CONSTRAINT FK_E39FC2A4E79FF843');
        $this->addSql('ALTER TABLE pack_report DROP CONSTRAINT FK_E39FC2A4A76ED395');
        $this->addSql('ALTER TABLE pack_subscription DROP CONSTRAINT FK_5C3DF87EE79FF843');
        $this->addSql('ALTER TABLE pack_subscription DROP CONSTRAINT FK_5C3DF87E1919B217');
        $this->addSql('ALTER TABLE pack_subscription DROP CONSTRAINT FK_5C3DF87E55B127A4');
        $this->addSql('DROP TABLE pack');
        $this->addSql('DROP TABLE pack_recipe');
        $this->addSql('DROP TABLE pack_report');
        $this->addSql('DROP TABLE pack_subscription');
        $this->addSql('ALTER TABLE household DROP kind');
        $this->addSql('ALTER TABLE household DROP packs_offered_at');
        $this->addSql('ALTER TABLE library_entry DROP CONSTRAINT FK_18844F5F9A1887DC');
        $this->addSql('DROP INDEX IDX_18844F5F9A1887DC');
        $this->addSql('ALTER TABLE library_entry DROP subscription_id');
    }
}
