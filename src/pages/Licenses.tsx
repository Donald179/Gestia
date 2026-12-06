import * as React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { supabase, errorMessage } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync } from "@/hooks/useData";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Table,
  TableSkeleton,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/format";
import {
  licenseDurationLabel,
  licenseUserLimitLabel,
} from "@/lib/licenses";

type LicenseCodeRecord = {
  license_id: string;
  code_value: string | null;
  duration_days: number;
  max_users: number;
  created_at: string;
  redeemed_at: string | null;
  organization_name: string | null;
  expires_at: string | null;
};

type OrganizationLicenseRecord = {
  organization_id: string;
  organization_name: string;
  organization_email: string | null;
  organization_phone: string | null;
  organization_city: string | null;
  activated_at: string | null;
  duration_days: number | null;
  max_users: number | null;
  expires_at: string | null;
  is_active: boolean;
};

function expiryLabel(expiresAt: string | null) {
  return expiresAt ? formatDateTime(expiresAt) : "—";
}

function remainingTimeLabel(expiresAt: string | null, now: number) {
  if (!expiresAt) return "—";

  const remainingMs = new Date(expiresAt).getTime() - now;

  if (remainingMs <= 0) return "Expirée";

  const totalMinutes = Math.floor(remainingMs / 60_000);
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days} j ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  return `${minutes} min`;
}

export function ActivateLicensePage() {
  const { org, orgId, can } = useOrg();
  const toast = useToast();
  const [code, setCode] = React.useState("");
  const [redeeming, setRedeeming] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const license = useAsync(async () => {
    const { data, error } = await supabase
      .from("organization_licenses")
      .select("activated_at, duration_days, max_users, expires_at, is_active")
      .eq("organization_id", orgId)
      .maybeSingle();

    if (error) throw error;
    return data ?? null;
  }, [orgId]);

  const canRedeem = can(["owner", "admin"]);

  const redeem = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!code.trim()) {
      return toast.error("Saisissez un code de licence.");
    }

    setRedeeming(true);

    const { error } = await supabase.rpc("redeem_license_code", {
      p_code: code.trim().toUpperCase(),
      p_org: orgId,
    });

    setRedeeming(false);

    if (error) {
      return toast.error("Activation impossible", errorMessage(error));
    }

    setCode("");
    license.reload();
    toast.success(
      "Licence activée",
      "Le code a été appliqué à cette entreprise."
    );
  };

  const active = Boolean(
    license.data?.is_active &&
      license.data.expires_at &&
      new Date(license.data.expires_at).getTime() > now
  );

  const expired = Boolean(
    !license.data ||
      !license.data.expires_at ||
      new Date(license.data.expires_at).getTime() <= now
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Licence"
        description={`Licence de l’entreprise ${org.name}.`}
      />

      {license.error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Impossible de vérifier la licence : {license.error}
        </div>
      )}

      {!license.error && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-sky-500" />
              État de la licence
            </CardTitle>
            <CardDescription>
              Chaque code active une seule entreprise et ne peut être utilisé
              qu’une fois.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {license.loading ? (
              <p className="text-sm text-slate-500">
                Vérification en cours…
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                {active ? (
                  <Badge tone="green">Active</Badge>
                ) : license.data?.is_active === false ? (
                  <Badge tone="amber">
                    Désactivée — lecture seule
                  </Badge>
                ) : (
                  <Badge tone="red">
                    {expired
                      ? "Absente ou expirée — lecture seule"
                      : "Inactive — lecture seule"}
                  </Badge>
                )}

                <span className="text-sm text-slate-600">
                  Durée :{" "}
                  <b>
                    {licenseDurationLabel(
                      license.data?.duration_days ?? null
                    )}
                  </b>
                </span>

                <span className="text-sm text-slate-600">
                  Utilisateurs :{" "}
                  <b>
                    {licenseUserLimitLabel(
                      license.data?.max_users ?? null
                    )}
                  </b>
                </span>

                <span className="text-sm text-slate-600">
                  Activée le :{" "}
                  <b>
                    {expiryLabel(
                      license.data?.activated_at ?? null
                    )}
                  </b>
                </span>

                <span className="text-sm text-slate-600">
                  Expiration :{" "}
                  <b>
                    {expiryLabel(
                      license.data?.expires_at ?? null
                    )}
                  </b>
                </span>

                <span className="text-sm text-slate-600">
                  Temps restant :{" "}
                  <b>
                    {remainingTimeLabel(
                      license.data?.expires_at ?? null,
                      now
                    )}
                  </b>
                </span>
              </div>
            )}

            {canRedeem ? (
              <form
                onSubmit={redeem}
                className="space-y-4 border-t border-slate-100 pt-5"
              >
                <Field
                  label="Code d’activation"
                  hint="Le code commence par GESTIA-. "
                >
                  <Input
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value)
                    }
                    placeholder="GESTIA-XXXX-XXXX-XXXX-XXXX"
                    autoComplete="off"
                  />
                </Field>

                <Button type="submit" loading={redeeming}>
                  <KeyRound /> Activer le code
                </Button>
              </form>
            ) : (
              <p className="border-t border-slate-100 pt-5 text-sm text-slate-500">
                Seuls le propriétaire ou un administrateur de
                l’entreprise peuvent activer un code.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function makeLicenseCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const random = new Uint8Array(16);

  crypto.getRandomValues(random);

  const chars = Array.from(
    random,
    (value) => alphabet[value & 31]
  );
  const groups: string[] = [];

  for (let i = 0; i < chars.length; i += 4) {
    groups.push(
      chars.slice(i, i + 4).join("")
    );
  }

  return `GESTIA-${groups.join("-")}`;
}

export function AdminLicensesPage() {
  const toast = useToast();

  const organizations = useAsync(async () => {
    const { data, error } =
      await supabase.rpc(
        "admin_list_organization_licenses"
      );

    if (error) throw error;
    return (data ?? []) as OrganizationLicenseRecord[];
  }, []);

  const codes = useAsync(async () => {
    const { data, error } =
      await supabase.rpc("admin_list_license_codes");

    if (error) throw error;
    return (data ?? []) as LicenseCodeRecord[];
  }, []);

  const [durationDays, setDurationDays] =
    React.useState("14");
  const [maxUsers, setMaxUsers] =
    React.useState("5");
  const [organizationId, setOrganizationId] =
    React.useState("");
  const [creating, setCreating] =
    React.useState(false);
  const [newCode, setNewCode] =
    React.useState<string | null>(null);
  const [pendingAction, setPendingAction] =
    React.useState<{
      id: string;
      name: string;
      action:
        | "deactivate"
        | "activate"
        | "delete";
    } | null>(null);
  const [actionLoading, setActionLoading] =
    React.useState(false);

  const getLicenseParameters = () => {
    const days = Number(durationDays);
    const users = Number(maxUsers);
    if (!Number.isSafeInteger(days) || days < 1 || days > 2147483647) {
      toast.error(
        "Nombre de jours invalide",
        "Saisissez un entier compris entre 1 et 2 147 483 647."
      );
      return null;
    }
    if (!Number.isSafeInteger(users) || users < 1 || users > 2147483647) {
      toast.error(
        "Nombre d’utilisateurs invalide",
        "Saisissez un entier compris entre 1 et 2 147 483 647."
      );
      return null;
    }
    return { days, users };
  };

  const createCode = async () => {
    const parameters = getLicenseParameters();
    if (!parameters) return;
    setCreating(true);

    const code = makeLicenseCode();

    const { error } =
      await supabase.rpc("create_license_code", {
        p_code: code,
        p_duration_days: parameters.days,
        p_max_users: parameters.users,
      });

    setCreating(false);

    if (error) {
      return toast.error(
        "Création impossible",
        errorMessage(error)
      );
    }

    setNewCode(code);
    codes.reload();
    toast.success("Code de licence créé");
  };

  const assignLicense = async () => {
    if (!organizationId) {
      return toast.error(
        "Choisissez une entreprise."
      );
    }

    const parameters = getLicenseParameters();
    if (!parameters) return;

    setCreating(true);

    const { error } =
      await supabase.rpc(
        "admin_assign_organization_license",
        {
          p_org: organizationId,
          p_duration_days: parameters.days,
          p_max_users: parameters.users,
        }
      );

    setCreating(false);

    if (error) {
      return toast.error(
        "Attribution impossible",
        errorMessage(error)
      );
    }

    toast.success("Licence attribuée");
    setOrganizationId("");
    organizations.reload();
  };

  const confirmLicenseAction = async () => {
    if (!pendingAction) return;

    setActionLoading(true);

    let error: {
      message: string;
      code?: string;
    } | null = null;

    if (pendingAction.action === "delete") {
      ({ error } =
        await supabase.rpc(
          "admin_delete_organization_license",
          {
            p_org: pendingAction.id,
          }
        ));
    } else {
      ({ error } =
        await supabase.rpc(
          "admin_set_organization_license_active",
          {
            p_org: pendingAction.id,
            p_active:
              pendingAction.action === "activate",
          }
        ));
    }

    setActionLoading(false);

    if (error) {
      return toast.error(
        "Modification impossible",
        errorMessage(error)
      );
    }

    toast.success(
      pendingAction.action === "delete"
        ? "Licence supprimée"
        : pendingAction.action === "activate"
          ? "Licence réactivée"
          : "Licence désactivée"
    );

    setPendingAction(null);
    organizations.reload();
  };

  const copyCode = async () => {
    if (!newCode) return;

    try {
      await navigator.clipboard.writeText(
        newCode
      );
      toast.success("Code copié");
    } catch {
      toast.error(
        "Copie impossible",
        "Vous pouvez sélectionner et copier le code affiché."
      );
    }
  };

  const copySavedCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Code copié");
    } catch {
      toast.error(
        "Copie impossible",
        "Vous pouvez sélectionner et copier le code affiché."
      );
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Retour à Gestia
        </Link>

        <PageHeader
          title="Gestion des licences"
          description="Gérez les licences des entreprises et créez des codes à transmettre aux clients."
        />

        <Card>
          <CardHeader>
            <CardTitle>
              Attribuer une licence à une entreprise
            </CardTitle>
            <CardDescription>
              Une licence active est prolongée ;
              une licence expirée ou désactivée
              redémarre à la date d’attribution.
            </CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Field label="Entreprise">
                <Select
                  value={organizationId}
                  onChange={(event) =>
                    setOrganizationId(
                      event.target.value
                    )
                  }
                  disabled={
                    organizations.loading ||
                    !!organizations.error
                  }
                >
                  <option value="">
                    Choisir une entreprise…
                  </option>

                  {organizations.data?.map(
                    (organization) => (
                      <option
                        key={
                          organization.organization_id
                        }
                        value={
                          organization.organization_id
                        }
                      >
                        {
                          organization.organization_name
                        }
                        {organization.organization_email
                          ? ` — ${organization.organization_email}`
                          : ""}
                      </option>
                    )
                  )}
                </Select>
              </Field>

              {organizations.error && (
                <p className="mt-1 text-xs text-red-600">
                  Impossible de charger les
                  entreprises :{" "}
                  {organizations.error}
                </p>
              )}
            </div>

            <div className="sm:w-44">
              <Field label="Durée (jours)">
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={durationDays}
                  onChange={(event) =>
                    setDurationDays(event.target.value)
                  }
                />
              </Field>
            </div>

            <div className="sm:w-48">
              <Field label="Nombre d’utilisateurs">
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={maxUsers}
                  onChange={(event) =>
                    setMaxUsers(event.target.value)
                  }
                />
              </Field>
            </div>

            <Button
              onClick={assignLicense}
              loading={creating}
              disabled={
                !organizationId ||
                organizations.loading ||
                !!organizations.error
              }
            >
              Attribuer
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              Licences des entreprises
            </CardTitle>
            <CardDescription>
              Consultez les durées, dates et états,
              puis désactivez ou supprimez une licence.
            </CardDescription>
          </CardHeader>

          {organizations.error ? (
            <p className="px-6 pb-6 text-sm text-red-600">
              Impossible de charger les licences :
              {" "}
              {organizations.error}
            </p>
          ) : organizations.loading ? (
            <TableSkeleton
              rows={4}
              cols={5}
            />
          ) : !organizations.data?.length ? (
            <EmptyState
              icon={KeyRound}
              title="Aucune entreprise"
              description="Les entreprises créées apparaîtront ici."
            />
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>Entreprise</TH>
                  <TH>Durée</TH>
                  <TH>Utilisateurs</TH>
                  <TH>Activée le</TH>
                  <TH>Expiration</TH>
                  <TH>État</TH>
                  <TH>Actions</TH>
                </tr>
              </THead>

              <tbody>
                {[...organizations.data]
                  .sort((a, b) => {
                    if (!a.expires_at) return 1;
                    if (!b.expires_at) return -1;

                    return (
                      new Date(
                        b.expires_at
                      ).getTime() -
                      new Date(
                        a.expires_at
                      ).getTime()
                    );
                  })
                  .map((item) => {
                    const hasLicense =
                      Boolean(item.expires_at);

                    const expired =
                      Boolean(
                        item.expires_at &&
                          new Date(
                            item.expires_at
                          ).getTime() <=
                            Date.now()
                      );

                    const active =
                      hasLicense &&
                      item.is_active &&
                      !expired;

                    const status =
                      !hasLicense ? (
                        <Badge tone="slate">
                          Aucune licence
                        </Badge>
                      ) : active ? (
                        <Badge tone="green">
                          Active
                        </Badge>
                      ) : !item.is_active ? (
                        <Badge tone="amber">
                          Désactivée
                        </Badge>
                      ) : (
                        <Badge tone="red">
                          Expirée
                        </Badge>
                      );

                    return (
                      <TR
                        key={
                          item.organization_id
                        }
                      >
                        <TD>
                          <p className="font-medium">
                            {
                              item.organization_name
                            }
                          </p>

                          <p className="text-xs text-slate-500">
                            {item.organization_email ||
                              item.organization_phone ||
                              item.organization_city ||
                              "—"}
                          </p>
                        </TD>

                        <TD>
                          {licenseDurationLabel(
                            item.duration_days
                          )}
                        </TD>

                        <TD>
                          {licenseUserLimitLabel(
                            item.max_users
                          )}
                        </TD>

                        <TD className="whitespace-nowrap">
                          {expiryLabel(
                            item.activated_at
                          )}
                        </TD>

                        <TD className="whitespace-nowrap">
                          {expiryLabel(
                            item.expires_at
                          )}
                        </TD>

                        <TD>{status}</TD>

                        <TD>
                          {hasLicense && (
                            <div className="flex gap-1">
                              {!expired && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    setPendingAction({
                                      id:
                                        item.organization_id,
                                      name:
                                        item.organization_name,
                                      action:
                                        item.is_active
                                          ? "deactivate"
                                          : "activate",
                                    })
                                  }
                                >
                                  {item.is_active
                                    ? "Désactiver"
                                    : "Réactiver"}
                                </Button>
                              )}

                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-red-600"
                                onClick={() =>
                                  setPendingAction({
                                    id:
                                      item.organization_id,
                                    name:
                                      item.organization_name,
                                    action: "delete",
                                  })
                                }
                              >
                                Supprimer
                              </Button>
                            </div>
                          )}
                        </TD>
                      </TR>
                    );
                  })}
              </tbody>
            </Table>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Créer un code</CardTitle>
            <CardDescription>
              Les codes sont à usage unique et
              commencent à courir lors de leur
              activation.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 sm:max-w-lg">
              <Field label="Durée (jours)">
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={durationDays}
                  onChange={(event) =>
                    setDurationDays(event.target.value)
                  }
                />
              </Field>
              <Field label="Nombre d’utilisateurs">
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={maxUsers}
                  onChange={(event) =>
                    setMaxUsers(event.target.value)
                  }
                />
              </Field>
            </div>

            <Button
              onClick={createCode}
              loading={creating}
            >
              <KeyRound /> Générer un code
            </Button>

            {newCode && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
                <code className="select-all font-mono text-sm font-semibold tracking-wide text-slate-900">
                  {newCode}
                </code>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyCode}
                >
                  <Copy /> Copier
                </Button>

                <p className="basis-full text-xs text-slate-600">
                  Le code est enregistré et reste visible
                  en toutes lettres dans la liste
                  « Codes créés » ci-dessous.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Codes créés</CardTitle>
            <CardDescription>
              Tous les codes générés sont affichés,
              qu’ils soient en attente ou activés.
              Les codes activés sont associés à leur
              entreprise et à leur date d’expiration.
            </CardDescription>
          </CardHeader>

          {codes.error ? (
            <p className="px-6 pb-6 text-sm text-red-600">
              Impossible de charger les codes :
              {" "}
              {codes.error}
            </p>
          ) : codes.loading ? (
            <TableSkeleton
              rows={3}
              cols={4}
            />
          ) : !codes.data?.length ? (
            <EmptyState
              icon={KeyRound}
              title="Aucun code créé"
              description="Les codes que vous générerez apparaîtront ici."
            />
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>Code d’activation</TH>
                  <TH>Durée</TH>
                  <TH>Utilisateurs</TH>
                  <TH>Créé le</TH>
                  <TH>État / entreprise</TH>
                  <TH>Expiration</TH>
                </tr>
              </THead>

              <tbody>
                {[...codes.data]
                  .sort((a, b) => {
                    if (!a.created_at) return 1;
                    if (!b.created_at) return -1;

                    return (
                      new Date(
                        b.created_at
                      ).getTime() -
                      new Date(
                        a.created_at
                      ).getTime()
                    );
                  })
                  .map((item) => (
                    <TR
                      key={item.license_id}
                    >
                      <TD className="whitespace-nowrap">
                        {item.code_value ? (
                          <div className="flex items-center gap-2">
                            <code className="font-mono text-xs font-semibold tracking-wide">
                              {item.code_value}
                            </code>
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={`Copier le code ${item.code_value}`}
                              onClick={() => {
                                if (item.code_value) {
                                  void copySavedCode(item.code_value);
                                }
                              }}
                            >
                              <Copy />
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">
                            Code créé avant cette mise à jour
                          </span>
                        )}
                      </TD>
                      <TD>
                        {licenseDurationLabel(
                          item.duration_days
                        )}
                      </TD>

                      <TD>
                        {licenseUserLimitLabel(
                          item.max_users
                        )}
                      </TD>

                      <TD className="whitespace-nowrap">
                        {formatDateTime(
                          item.created_at
                        )}
                      </TD>

                      <TD>
                        {item.redeemed_at ? (
                          <div>
                            <Badge tone="green">
                              Activé
                            </Badge>

                            <p className="mt-1 text-xs text-slate-500">
                              {item.organization_name ??
                                "Entreprise supprimée"}
                            </p>
                          </div>
                        ) : (
                          <Badge tone="slate">
                            En attente d’activation
                          </Badge>
                        )}
                      </TD>

                      <TD className="whitespace-nowrap">
                        {expiryLabel(
                          item.expires_at
                        )}
                      </TD>
                    </TR>
                  ))}
              </tbody>
            </Table>
          )}
        </Card>

        <ConfirmDialog
          open={!!pendingAction}
          onClose={() =>
            setPendingAction(null)
          }
          onConfirm={
            confirmLicenseAction
          }
          loading={actionLoading}
          title={
            pendingAction?.action ===
            "delete"
              ? "Supprimer la licence ?"
              : pendingAction?.action ===
                  "activate"
                ? "Réactiver la licence ?"
                : "Désactiver la licence ?"
          }
          message={
            pendingAction?.action ===
            "delete"
              ? `La licence de ${pendingAction.name} sera supprimée. Les données de l’entreprise seront immédiatement en lecture seule.`
              : pendingAction?.action ===
                  "activate"
                ? `La licence de ${pendingAction.name} sera réactivée jusqu’à sa date d’expiration.`
                : `La licence de ${pendingAction?.name} sera désactivée et l’entreprise passera immédiatement en lecture seule.`
          }
          confirmLabel={
            pendingAction?.action ===
            "delete"
              ? "Supprimer"
              : pendingAction?.action ===
                  "activate"
                ? "Réactiver"
                : "Désactiver"
          }
          destructive={
            pendingAction?.action !==
            "activate"
          }
        />
      </div>
    </div>
  );
}
