import type { AppLocale } from "../app-locale.ts"
import type { SpacesSchemaConfirmation } from "./spaces-client.ts"

interface SpacesCopy {
  project: string
  month: string
  confirm: string
  cancel: string
  prototype: string
  header: string
  create: string
  deploy: string
  billing: string
  access: string
  deployment: string
  schema: string
  schemaChanges: Record<SpacesSchemaConfirmation, string>
}

export const spacesCopy: Record<AppLocale, SpacesCopy> = {
  en: {
    project: "Project",
    month: "month",
    header: "Spaces",
    confirm: "Confirm",
    cancel: "Cancel",
    prototype: "Prototype first",
    create: "Create one Space and deploy this website",
    deploy: "Deploy this website to the existing Space",
    billing:
      "Charged immediately for one month and renewed automatically each month. Deleting does not refund the current period. Insufficient renewal balance suspends the website; after the grace period its data is permanently deleted.",
    access: "Team visibility protects the website entrance; the app must enforce its own database access permissions.",
    deployment:
      "This updates the live backend and frontend. The new backend goes live before the site is uploaded; if the site upload then fails, the new backend stays live. Frontend rollback does not restore the database.",
    schema:
      "This backend changes its database schema in a way that can break code that is already live. Confirm to apply it.",
    schemaChanges: {
      column_rename: "A column is renamed.",
      unique_index: "A unique index is added to an existing table.",
    },
  },
  "zh-CN": {
    project: "项目",
    month: "月",
    header: "Spaces",
    confirm: "确认使用",
    cancel: "取消",
    prototype: "先做原型",
    create: "创建一个 Space 并部署本次网站",
    deploy: "将本次网站部署到已有 Space",
    billing:
      "创建立即收取一个月费用，之后每月自动续费。删除不退还当前周期费用。续费余额不足会暂停网站，宽限期结束后数据将被永久删除。",
    access: "团队可见性只保护网站入口，应用必须自行验证数据库访问权限。",
    deployment:
      "这将更新线上后端和前端。新后端会先于网站上线；之后网站上传失败时，新后端仍保持生效。前端回滚不会恢复数据库。",
    schema: "本次后端的数据表结构变更可能让已上线的代码出错。确认后才会应用。",
    schemaChanges: { column_rename: "重命名一个列。", unique_index: "给已有的表添加唯一索引。" },
  },
  "zh-TW": {
    project: "專案",
    month: "月",
    header: "Spaces",
    confirm: "確認使用",
    cancel: "取消",
    prototype: "先做原型",
    create: "建立一個 Space 並部署本次網站",
    deploy: "將本次網站部署到現有 Space",
    billing:
      "建立時立即收取一個月費用，之後每月自動續費。刪除不退還當期費用。續費餘額不足會暫停網站，寬限期結束後資料將永久刪除。",
    access: "團隊可見性只保護網站入口，應用程式必須自行驗證資料庫存取權限。",
    deployment:
      "這將更新線上後端和前端。新後端會先於網站上線；之後網站上傳失敗時，新後端仍保持生效。前端回復不會還原資料庫。",
    schema: "本次後端的資料表結構變更可能讓已上線的程式碼出錯。確認後才會套用。",
    schemaChanges: { column_rename: "重新命名一個欄位。", unique_index: "為既有的資料表新增唯一索引。" },
  },
  ja: {
    project: "プロジェクト",
    month: "月",
    header: "Spaces",
    confirm: "確認して実行",
    cancel: "キャンセル",
    prototype: "先に試作",
    create: "Space を1つ作成し、このサイトをデプロイ",
    deploy: "既存の Space にサイトをデプロイ",
    billing:
      "作成時に1か月分を請求し、毎月自動更新します。削除しても当期分は返金されません。残高不足で停止し、猶予期間後にデータを完全に削除します。",
    access: "チーム公開設定はサイト入口のみを保護します。データベースの権限はアプリ側で検証が必要です。",
    deployment:
      "公開中のバックエンドとフロントエンドを更新します。新しいバックエンドはサイトより先に公開され、その後サイトのアップロードに失敗しても新しいバックエンドは残ります。フロントエンドの復元はデータベースを復元しません。",
    schema: "このバックエンドのスキーマ変更は、公開中のコードを壊す可能性があります。確認すると適用します。",
    schemaChanges: {
      column_rename: "列の名前を変更します。",
      unique_index: "既存のテーブルに一意インデックスを追加します。",
    },
  },
  ko: {
    project: "프로젝트",
    month: "월",
    header: "Spaces",
    confirm: "확인 후 실행",
    cancel: "취소",
    prototype: "먼저 시제품 제작",
    create: "Space 하나를 만들고 웹사이트 배포",
    deploy: "기존 Space에 웹사이트 배포",
    billing:
      "생성 즉시 한 달 요금이 청구되며 매월 자동 갱신됩니다. 삭제해도 현재 기간은 환불되지 않습니다. 잔액 부족 시 중지되고 유예 기간 후 데이터가 영구 삭제됩니다.",
    access: "팀 공개 설정은 사이트 입구만 보호합니다. 앱이 데이터베이스 접근 권한을 검증해야 합니다.",
    deployment:
      "운영 중인 백엔드와 프런트엔드를 갱신합니다. 새 백엔드가 사이트보다 먼저 적용되며, 이후 사이트 업로드가 실패해도 새 백엔드는 유지됩니다. 프런트엔드 롤백은 데이터베이스를 복구하지 않습니다.",
    schema: "이 백엔드의 스키마 변경은 이미 운영 중인 코드를 깨뜨릴 수 있습니다. 확인하면 적용합니다.",
    schemaChanges: { column_rename: "열 이름을 변경합니다.", unique_index: "기존 테이블에 고유 인덱스를 추가합니다." },
  },
  ru: {
    project: "Проект",
    month: "месяц",
    header: "Spaces",
    confirm: "Подтвердить",
    cancel: "Отмена",
    prototype: "Сначала прототип",
    create: "Создать один Space и развернуть сайт",
    deploy: "Развернуть сайт в существующем Space",
    billing:
      "Месяц оплачивается сразу, затем продлевается автоматически. Удаление не возвращает оплату текущего периода. При нехватке средств сайт приостанавливается, а после льготного периода данные удаляются навсегда.",
    access: "Доступ команды защищает только вход на сайт. Приложение должно проверять права доступа к базе данных.",
    deployment:
      "Обновляются рабочие сервер и интерфейс. Новый сервер включается до загрузки сайта; если загрузка сайта затем не удастся, новый сервер останется активным. Откат интерфейса не восстанавливает базу данных.",
    schema: "Изменение схемы базы данных может сломать уже работающий код. Подтвердите, чтобы применить его.",
    schemaChanges: {
      column_rename: "Столбец переименовывается.",
      unique_index: "К существующей таблице добавляется уникальный индекс.",
    },
  },
  fr: {
    project: "Projet",
    month: "mois",
    header: "Spaces",
    confirm: "Confirmer",
    cancel: "Annuler",
    prototype: "Créer un prototype",
    create: "Créer un Space et déployer ce site",
    deploy: "Déployer ce site dans le Space existant",
    billing:
      "Un mois est facturé immédiatement, puis renouvelé automatiquement chaque mois. La suppression ne rembourse pas la période en cours. Un solde insuffisant suspend le site ; après le délai de grâce, ses données sont définitivement supprimées.",
    access:
      "La visibilité d’équipe protège seulement l’entrée du site. L’application doit vérifier les autorisations de la base de données.",
    deployment:
      "Le serveur et l’interface en production seront mis à jour. Le nouveau serveur est activé avant l’envoi du site ; si l’envoi du site échoue ensuite, il reste actif. Restaurer l’interface ne restaure pas la base de données.",
    schema: "Ce changement de schéma peut casser le code déjà en production. Confirmez pour l’appliquer.",
    schemaChanges: {
      column_rename: "Une colonne est renommée.",
      unique_index: "Un index unique est ajouté à une table existante.",
    },
  },
  es: {
    project: "Proyecto",
    month: "mes",
    header: "Spaces",
    confirm: "Confirmar",
    cancel: "Cancelar",
    prototype: "Primero un prototipo",
    create: "Crear un Space y desplegar este sitio",
    deploy: "Desplegar este sitio en el Space existente",
    billing:
      "Se cobra un mes inmediatamente y se renueva automáticamente cada mes. Eliminarlo no reembolsa el período actual. Un saldo insuficiente suspende el sitio; tras el período de gracia sus datos se eliminan permanentemente.",
    access:
      "La visibilidad del equipo solo protege la entrada al sitio. La aplicación debe verificar los permisos de la base de datos.",
    deployment:
      "Se actualizan el servidor y la interfaz en producción. El nuevo servidor se activa antes de subir el sitio; si la subida del sitio falla después, el nuevo servidor sigue activo. Revertir la interfaz no restaura la base de datos.",
    schema: "Este cambio de esquema puede romper el código que ya está en producción. Confirma para aplicarlo.",
    schemaChanges: {
      column_rename: "Se renombra una columna.",
      unique_index: "Se añade un índice único a una tabla existente.",
    },
  },
}
