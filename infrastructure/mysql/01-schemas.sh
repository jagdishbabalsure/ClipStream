#!/bin/sh
set -eu

provision_schema() {
    schema="$1"
    password="$2"
    case "$password" in
        ''|*[!A-Za-z0-9]*) echo "Database passwords must be alphanumeric" >&2; return 1 ;;
    esac
    MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --protocol=socket -u root <<SQL
CREATE DATABASE IF NOT EXISTS \`${schema}_db\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '${schema}_app'@'%' IDENTIFIED BY '${password}';
GRANT ALL PRIVILEGES ON \`${schema}_db\`.* TO '${schema}_app'@'%';
SQL
}
provision_schema user "$USER_DB_PASSWORD"
provision_schema video "$VIDEO_DB_PASSWORD"
provision_schema feed "$FEED_DB_PASSWORD"
provision_schema engagement "$ENGAGEMENT_DB_PASSWORD"
provision_schema analytics "$ANALYTICS_DB_PASSWORD"
