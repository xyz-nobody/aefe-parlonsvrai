#!/usr/bin/env bash
set +x
set -euo pipefail
umask 077

usage() {
  printf 'Usage: %s generate [worker] | restore <fichier.txt> [worker]\n' "${0##*/}" >&2
  exit 2
}

mode=${1:-}
case $mode in
  generate) [[ $# -le 2 ]] || usage; worker=${2:-aefe-parlonsvrai} ;;
  restore) [[ $# -ge 2 && $# -le 3 ]] || usage; worker=${3:-aefe-parlonsvrai} ;;
  *) usage ;;
esac
[[ $worker =~ ^[a-z0-9][a-z0-9-]*$ ]] || usage

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
names=(CONTACT_KEY PHONE_INDEX_KEY BOOTSTRAP_TOKEN)
declare -A values

if [[ $mode == generate ]]; then
  for name in "${names[@]}"; do
    values[$name]=$(openssl rand -hex 32)
  done
  backup=$(mktemp /tmp/aefe-parlonsvrai-secrets.XXXXXXXX.txt)
  for name in "${names[@]}"; do
    printf '%s=%s\n' "$name" "${values[$name]}"
  done > "$backup"
  printf 'Sauvegarde créée : %s\n' "$backup"
else
  backup=$2
  if [[ ! -f $backup || ! -r $backup ]]; then
    printf 'Fichier de sauvegarde illisible.\n' >&2
    exit 1
  fi
  while IFS= read -r line || [[ -n $line ]]; do
    line=${line%$'\r'}
    [[ -z $line ]] && continue
    name=${line%%=*}
    case $name in
      CONTACT_KEY|PHONE_INDEX_KEY|BOOTSTRAP_TOKEN) ;;
      *) printf 'Entrée inconnue dans la sauvegarde.\n' >&2; exit 1 ;;
    esac
    if [[ $line != *=* || -n ${values[$name]+present} ]]; then
      printf 'Entrée invalide ou répétée pour %s.\n' "$name" >&2
      exit 1
    fi
    values[$name]=${line#*=}
  done < "$backup"
fi

for name in "${names[@]}"; do
  value=${values[$name]:-}
  if [[ $name == CONTACT_KEY ]]; then
    [[ $value =~ ^[0-9a-fA-F]{64}$ ]] && continue
  else
    [[ ${#value} -ge 32 && ! $value =~ [[:space:][:cntrl:]] ]] && continue
  fi
  printf 'Valeur manquante ou invalide pour %s.\n' "$name" >&2
  exit 1
done

if ! command -v wrangler > /dev/null; then
  printf 'Wrangler est introuvable. La sauvegarde reste disponible.\n' >&2
  exit 1
fi

cd -- "$repo"
for name in "${names[@]}"; do
  if ! printf '%s' "${values[$name]}" | wrangler secret put "$name" --name "$worker" --config wrangler.toml; then
    printf 'Échec pour %s. Relancez le mode restore avec la même sauvegarde pour reprendre.\n' "$name" >&2
    exit 1
  fi
done
printf 'Trois secrets configurés sur %s.\n' "$worker"
