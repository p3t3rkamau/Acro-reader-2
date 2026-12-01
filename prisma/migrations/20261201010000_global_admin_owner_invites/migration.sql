-- Allow invitations issued by the synthetic global administrator identity.
-- Existing organisation invitations keep their inviter relationship.
ALTER TABLE "organization_invitations" ALTER COLUMN "invitedById" DROP NOT NULL;
ALTER TABLE "organization_invitations" ADD COLUMN "invitedByAdminEmail" TEXT;
ALTER TABLE "organization_invitations" DROP CONSTRAINT "organization_invitations_invitedById_fkey";
ALTER TABLE "organization_invitations"
  ADD CONSTRAINT "organization_invitations_invitedById_fkey"
  FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
