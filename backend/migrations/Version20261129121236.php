<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261129121236 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Household invites: links to join a household.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE household_invite (id UUID NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, expires_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, shared_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, accepted_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, code VARCHAR(6) NOT NULL, email VARCHAR(180) DEFAULT NULL, accepted_by_id UUID DEFAULT NULL, household_id UUID NOT NULL, created_by_id UUID NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_EEECD5C277153098 ON household_invite (code)');
        $this->addSql('CREATE INDEX household_invite_household ON household_invite (household_id)');
        $this->addSql('CREATE INDEX IDX_EEECD5C220F699D9 ON household_invite (accepted_by_id)');
        $this->addSql('CREATE INDEX IDX_EEECD5C2B03A8386 ON household_invite (created_by_id)');
        $this->addSql('ALTER TABLE household_invite ADD CONSTRAINT FK_EEECD5C220F699D9 FOREIGN KEY (accepted_by_id) REFERENCES "user" (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE household_invite ADD CONSTRAINT FK_EEECD5C2E79FF843 FOREIGN KEY (household_id) REFERENCES household (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE household_invite ADD CONSTRAINT FK_EEECD5C2B03A8386 FOREIGN KEY (created_by_id) REFERENCES "user" (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE household_invite DROP CONSTRAINT FK_EEECD5C220F699D9');
        $this->addSql('ALTER TABLE household_invite DROP CONSTRAINT FK_EEECD5C2E79FF843');
        $this->addSql('ALTER TABLE household_invite DROP CONSTRAINT FK_EEECD5C2B03A8386');
        $this->addSql('DROP TABLE household_invite');
    }
}
