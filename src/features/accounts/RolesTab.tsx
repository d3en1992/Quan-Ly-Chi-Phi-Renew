// Subtab VAI TRÒ & QUYỀN: bấm ô để đổi Ẩn → Xem → Nhập → Toàn quyền; quyền đặc biệt; phạm vi công trình;
// tạo / nhân bản / đổi tên / xóa vai trò. Cột Admin luôn Toàn quyền, không sửa được.
import { Fragment, useState } from 'react';
import { Button, Icon } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm';
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from '@/components/ui/dropdown';
import { Field, Input, Select } from '@/components/ui/input';
import { Card, CardHeader, ErrorState, LoadingState, Note, Pill } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { useAccess, useAuth } from '@/app/auth';
import { useNavigate } from 'react-router-dom';
import { moduleGroups } from '@/app/nav';
import { LEVEL_LABEL, nextLevel, SPECIAL_LABEL, hasLevel, SPECIALS, SWITCHABLE, type Level, type PermissionMap, type SpecialKey } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import {
  useAccounts,
  useAppModules,
  useCreateRole,
  useDeleteRole,
  useRolePermissions,
  useRoles,
  useSetDisabledModules,
  useSetPermission,
  useUpdateRole,
} from './api';
import type { Role } from './schema';

const levelClass: Record<Level, string> = {
  none: 'border-line bg-surface text-faint',
  view: 'border-transparent bg-surface-2 text-muted',
  add: 'border-transparent bg-accent-soft text-accent',
  full: 'border-transparent bg-good-soft text-good',
};

export function LevelBadge({ level }: { level: Level }) {
  return (
    <span className={cn('inline-flex rounded-md border px-2 py-[3px] text-[11.5px] font-semibold whitespace-nowrap', levelClass[level])}>
      {LEVEL_LABEL[level]}
    </span>
  );
}

export function RolesTab() {
  const access = useAccess();
  const canEdit = access.permissions.accounts === 'full';
  const roles = useRoles();
  const perms = useRolePermissions();
  const modules = useAppModules();
  const accounts = useAccounts();
  const setPerm = useSetPermission();
  const updateRole = useUpdateRole();
  const deleteRole = useDeleteRole();
  const setDisabled = useSetDisabledModules();
  const { setPreview } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [roleSheet, setRoleSheet] = useState<null | { mode: 'new' | 'clone' | 'rename'; role?: Role }>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);

  if (roles.isLoading || perms.isLoading || modules.isLoading) return <LoadingState />;
  const err = roles.error ?? perms.error ?? modules.error;
  if (err)
    return (
      <ErrorState
        error={err}
        onRetry={() => {
          void roles.refetch();
          void perms.refetch();
          void modules.refetch();
        }}
      />
    );

  const roleList = roles.data ?? [];
  const levelOf = (roleId: string, module: string): Level =>
    perms.data?.find((p) => p.role_id === roleId && p.module === module)?.level ?? 'none';
  const peopleOf = (roleId: string) => (accounts.data ?? []).filter((a) => a.role_id === roleId).map((a) => a.display_name);

  const disabled = access.company.disabled_modules ?? [];
  const toggleModule = (key: string, label: string) => {
    const off = disabled.includes(key);
    setDisabled.mutate({ companyId: access.company.id, disabled: off ? disabled.filter((k) => k !== key) : [...disabled, key] }, {
      onSuccess: () => toast(off ? `Đã bật lại ${label}` : `Đã tắt ${label} cho cả công ty. Dữ liệu và mức quyền vẫn còn.`),
      onError: (e) => toast(e.message, 'error'),
    });
  };
  /** Quyền thật của vai trò sau khi trừ mục đang tắt */
  const permsOfRole = (r: Role): PermissionMap => Object.fromEntries((modules.data ?? []).map((m) => [m.key, disabled.includes(m.key) ? 'none' : levelOf(r.id, m.key)]));
  const tryRole = (r: Role) => {
    setPreview({ id: r.id, name: r.name, permissions: permsOfRole(r), special: { see_contact_ids: r.see_contact_ids, edit_others: r.edit_others, purge_trash: r.purge_trash } });
    navigate('/');
  };
  /** Ẩn Lợi nhuận mà vẫn thấy Đã thu cạnh Đã chi thì tự trừ ra lãi */
  const leaky = roleList.filter((r) => { const p = permsOfRole(r); return !r.is_admin && !hasLevel(p, 'profit') && hasLevel(p, 'receipts') && hasLevel(p, 'projects'); });

  const clickCell = (role: Role, module: string) => {
    if (!canEdit || role.is_admin) return;
    const level = nextLevel(levelOf(role.id, module));
    setPerm.mutate(
      { roleId: role.id, modules: [module], level, companyId: access.company.id },
      { onError: (e) => toast(e.message, 'error') },
    );
  };
  /** Đặt cả nhóm (các mục quyền cùng nằm trong 1 tab): mức chung hiện tại → mức kế tiếp; khác nhau → Xem */
  const setGroup = (role: Role, keys: string[], same: Level | null) => {
    if (!canEdit || role.is_admin) return;
    const level = same ? nextLevel(same) : 'view';
    setPerm.mutate({ roleId: role.id, modules: keys, level, companyId: access.company.id }, { onError: (e) => toast(e.message, 'error') });
  };
  // Xếp các mục quyền theo tab trên menu (nav.ts); mục nào chưa nằm trong tab nào → nhóm "Khác"
  const allModules = modules.data ?? [];
  const groups = moduleGroups().map((g) => ({ title: g.title, modules: allModules.filter((m) => (g.modules as string[]).includes(m.key)) }));
  const grouped = new Set(groups.flatMap((g) => g.modules.map((m) => m.key)));
  const rest = allModules.filter((m) => !grouped.has(m.key));
  if (rest.length) groups.push({ title: 'Khác', modules: rest });

  const toggleSpecial = (role: Role, key: SpecialKey) => {
    if (!canEdit || role.is_admin) return;
    updateRole.mutate({ id: role.id, [key]: !role[key] }, { onError: (e) => toast(e.message, 'error') });
  };
  const toggleScope = (role: Role) => {
    if (!canEdit || role.is_admin) return;
    updateRole.mutate(
      { id: role.id, default_project_scope: role.default_project_scope === 'all' ? 'assigned' : 'all' },
      { onError: (e) => toast(e.message, 'error') },
    );
  };

  const cellBtn = 'rounded-md disabled:cursor-default';

  return (
    <>
      <Card>
        <CardHeader
          title="Vai trò & quyền"
          sub="bấm một ô để đổi: Ẩn → Xem → Nhập → Toàn quyền"
          actions={
            canEdit ? (
              <>
                <DropdownMenu>
                  <DropdownTrigger asChild>
                    <Button>
                      <Icon name="content_copy" />
                      Nhân bản vai trò
                    </Button>
                  </DropdownTrigger>
                  <DropdownContent>
                    {roleList.map((r) => (
                      <DropdownItem key={r.id} onSelect={() => setRoleSheet({ mode: 'clone', role: r })}>
                        Từ “{r.name}”
                      </DropdownItem>
                    ))}
                  </DropdownContent>
                </DropdownMenu>
                <Button variant="primary" onClick={() => setRoleSheet({ mode: 'new' })}>
                  <Icon name="add" />
                  Tạo vai trò mới
                </Button>
              </>
            ) : null
          }
        />
        <div className="tbl tbl-tight tbl-sticky">
          <table data-testid="perm-table">
            <thead>
              <tr>
                <th>Mục</th>
                <th className="!text-center" title="Tắt là ẩn với mọi người trong công ty, kể cả Admin">Đang dùng</th>
                {roleList.map((r) => {
                  const people = peopleOf(r.id);
                  return (
                    <th key={r.id} className="!text-center" data-role={r.name}>
                      <div className="inline-flex items-center gap-0.5">
                        {r.name}
                        {canEdit && !r.is_admin ? (
                          <DropdownMenu>
                            <DropdownTrigger asChild>
                              <button type="button" aria-label={`Tùy chọn vai trò ${r.name}`} className="text-faint">
                                <Icon name="more_vert" className="text-[16px]" />
                              </button>
                            </DropdownTrigger>
                            <DropdownContent>
                              {access.role.is_admin ? (
                                <DropdownItem onSelect={() => tryRole(r)}>
                                  <Icon name="visibility" className="text-[18px] text-faint" />
                                  Xem thử vai trò này
                                </DropdownItem>
                              ) : null}
                              <DropdownItem onSelect={() => setRoleSheet({ mode: 'rename', role: r })}>
                                <Icon name="edit" className="text-[18px] text-faint" />
                                Đổi tên
                              </DropdownItem>
                              <DropdownItem danger onSelect={() => setDeleting(r)}>
                                <Icon name="delete" className="text-[18px]" />
                                Xóa vai trò
                              </DropdownItem>
                            </DropdownContent>
                          </DropdownMenu>
                        ) : null}
                      </div>
                      <div className="mx-auto max-w-[110px] truncate font-normal text-muted" title={people.join(', ')}>
                        {people.length ? people.join(', ') : 'chưa có ai'}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.title}>
                  {g.modules.length > 1 ? (
                    <tr data-group={g.title} className="bg-surface-2">
                      <td className="text-[11px] font-semibold tracking-[.06em] whitespace-nowrap text-muted uppercase">{g.title}</td>
                      <td />
                      {roleList.map((r) => {
                        const lvs = g.modules.map((m) => (r.is_admin ? 'full' : levelOf(r.id, m.key)));
                        const same = lvs.every((l) => l === lvs[0]) ? lvs[0]! : null;
                        return (
                          <td key={r.id} className="text-center">
                            {canEdit && !r.is_admin ? (
                              <button
                                type="button"
                                className="rounded-md px-1.5 py-0.5 text-[11px] text-muted hover:bg-surface"
                                data-group-cell={`${r.name}|${g.title}`}
                                title="Đặt cùng một mức cho cả nhóm"
                                onClick={() => setGroup(r, g.modules.map((m) => m.key), same)}
                              >
                                cả nhóm: {same ? LEVEL_LABEL[same] : 'khác nhau'}
                              </button>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  ) : null}
                  {g.modules.map((m) => (
                    <tr key={m.key} data-module={m.key}>
                      <td className="whitespace-nowrap">
                        {g.modules.length > 1 ? <span className="pl-3">{m.label}</span> : <b className="font-semibold">{m.label}</b>}
                      </td>
                      <td className="text-center">
                        {(SWITCHABLE as readonly string[]).includes(m.key) ? (
                          <button type="button" role="switch" aria-checked={!disabled.includes(m.key)} aria-label={`Đang dùng ${m.label}`} data-switch={m.key}
                            disabled={!access.role.is_admin || setDisabled.isPending} onClick={() => toggleModule(m.key, m.label)}
                            className={cn('relative inline-block h-[18px] w-8 rounded-full align-middle transition disabled:cursor-default', disabled.includes(m.key) ? 'bg-line' : 'bg-good')}>
                            <span className={cn('absolute top-[2px] size-[14px] rounded-full bg-white transition-all', disabled.includes(m.key) ? 'left-[2px]' : 'left-[16px]')} />
                          </button>
                        ) : null}
                      </td>
                      {roleList.map((r) => {
                        const lv: Level = r.is_admin ? 'full' : levelOf(r.id, m.key);
                        return (
                          <td key={r.id} className={cn('text-center', disabled.includes(m.key) && 'opacity-40')}>
                            <button
                              type="button"
                              className={cellBtn}
                              disabled={!canEdit || r.is_admin}
                              data-cell={`${r.name}|${m.key}`}
                              aria-label={`${m.label} — ${r.name}: ${LEVEL_LABEL[lv]}`}
                              title={r.is_admin ? 'Admin luôn toàn quyền' : 'Bấm để đổi mức'}
                              onClick={() => clickCell(r, m.key)}
                            >
                              <LevelBadge level={lv} />
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
              <tr>
                <td
                  colSpan={roleList.length + 2}
                  className="bg-surface-2 text-[11px] tracking-[.06em] text-faint uppercase"
                >
                  Quyền đặc biệt
                </td>
              </tr>
              {SPECIALS.map((key) => (
                <tr key={key}>
                  <td className="whitespace-nowrap">{SPECIAL_LABEL[key]}</td>
                  <td />
                  {roleList.map((r) => {
                    const on = r.is_admin || r[key];
                    return (
                      <td key={r.id} className="text-center">
                        <button
                          type="button"
                          className={cellBtn}
                          disabled={!canEdit || r.is_admin}
                          aria-label={`${SPECIAL_LABEL[key]} — ${r.name}: ${on ? 'có' : 'không'}`}
                          onClick={() => toggleSpecial(r, key)}
                        >
                          <Icon name={on ? 'check_circle' : 'remove'} className={on ? 'text-good' : 'text-faint'} />
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <td className="whitespace-nowrap">Phạm vi công trình (mặc định khi tạo tài khoản)</td>
                <td />
                {roleList.map((r) => (
                  <td key={r.id} className="text-center">
                    <button
                      type="button"
                      className={cellBtn}
                      disabled={!canEdit || r.is_admin}
                      onClick={() => toggleScope(r)}
                    >
                      {r.default_project_scope === 'all' ? 'Tất cả' : <Pill tone="warn">Được giao</Pill>}
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
      {leaky.length ? (
        <Note icon="warning"><span data-testid="perm-leak">{leaky.map((r) => r.name).join(', ')}: đang ẩn Lợi nhuận nhưng vẫn thấy Đã thu và Đã chi, tự trừ là ra lãi. Muốn giấu hẳn thì ẩn luôn mục Thu tiền.</span></Note>
      ) : null}
      <Note>
        <b>Nhập</b> = thêm mới và sửa dòng của chính mình. <b>Toàn quyền</b> = sửa / xóa mọi dòng. Admin luôn toàn quyền,
        không tự khóa được mình. Đổi quyền xong, menu của người dùng vai trò đó tự đổi trong vòng 1 phút.{' '}
        <b>Đang dùng</b> tắt = ẩn mục đó với cả công ty, dữ liệu vẫn còn, bật lại lúc nào cũng được.
      </Note>
      <div className="sm:hidden">
        <Note icon="desktop_windows">Sửa bảng quyền chi tiết nên làm trên máy tính / máy tính bảng.</Note>
      </div>

      {roleSheet ? (
        <RoleSheet
          mode={roleSheet.mode}
          role={roleSheet.mode === 'new' ? undefined : roleSheet.role}
          roles={roleList}
          permsOf={(roleId) =>
            (modules.data ?? []).map((m) => ({ module: m.key, level: roleList.find((r) => r.id === roleId)?.is_admin ? ('full' as Level) : levelOf(roleId, m.key) }))
          }
          onClose={() => setRoleSheet(null)}
        />
      ) : null}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title="Xóa vai trò?"
        message={
          <>
            Xóa vai trò <b>{deleting?.name}</b>. Chỉ xóa được khi không còn ai dùng vai trò này.
          </>
        }
        confirmLabel="Xóa"
        danger
        busy={deleteRole.isPending}
        onConfirm={() =>
          deleting &&
          deleteRole.mutate(deleting.id, {
            onSuccess: () => {
              toast('Đã xóa vai trò');
              setDeleting(null);
            },
            onError: (e) => toast(e.message, 'error'),
          })
        }
      />
    </>
  );
}

function RoleSheet({
  mode,
  role,
  roles,
  permsOf,
  onClose,
}: {
  mode: 'new' | 'clone' | 'rename';
  role?: Role;
  roles: Role[];
  permsOf: (roleId: string) => { module: string; level: Level }[];
  onClose: () => void;
}) {
  const access = useAccess();
  const create = useCreateRole();
  const update = useUpdateRole();
  const toast = useToast();
  const [name, setName] = useState(mode === 'rename' ? (role?.name ?? '') : mode === 'clone' ? `${role?.name ?? ''} (bản sao)` : '');
  const [srcId, setSrcId] = useState(role?.id ?? '');
  const title = mode === 'rename' ? 'Đổi tên vai trò' : mode === 'clone' ? 'Nhân bản vai trò' : 'Tạo vai trò mới';

  const save = async () => {
    const n = name.trim();
    if (!n) return toast('Nhập tên vai trò', 'error');
    if (roles.some((r) => r.name.toLowerCase() === n.toLowerCase() && r.id !== role?.id)) return toast('Tên vai trò đã có', 'error');
    try {
      if (mode === 'rename' && role) await update.mutateAsync({ id: role.id, name: n });
      else {
        const src = mode === 'clone' ? roles.find((r) => r.id === srcId) : undefined;
        await create.mutateAsync({ name: n, companyId: access.company.id, copyFrom: src, copyPerms: src ? permsOf(src.id) : undefined });
      }
      toast(mode === 'rename' ? 'Đã đổi tên' : 'Đã tạo vai trò');
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  return (
    <Sheet
      open
      onOpenChange={(v) => !v && onClose()}
      title={title}
      footer={
        <>
          <div className="flex-1" />
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" disabled={create.isPending || update.isPending} onClick={save}>
            <Icon name="save" />
            Lưu
          </Button>
        </>
      }
    >
      {mode === 'clone' ? (
        <Field label="Nhân bản từ">
          <Select value={srcId} onChange={(e) => setSrcId(e.target.value)}>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field label="Tên vai trò">
        <Input name="role_name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      {mode === 'new' ? <Note>Vai trò mới bắt đầu với mọi mục = Ẩn. Bấm từng ô trong bảng để mở quyền.</Note> : null}
      {mode === 'clone' && roles.find((r) => r.id === srcId)?.is_admin ? (
        <Note>Nhân bản từ Admin: bản sao có mọi mục Toàn quyền nhưng không phải Admin (không quản lý được tài khoản nếu anh tắt mục đó).</Note>
      ) : null}
    </Sheet>
  );
}
