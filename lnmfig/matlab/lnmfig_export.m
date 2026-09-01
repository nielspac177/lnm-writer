function lnmfig_export(args_json)
% LNMFIG_EXPORT  Export Lead-DBS geometry that Python cannot read, as plain files.
%
%   lnmfig_export('/path/to/lnmfig_export_args.json')
%
% Runs under `matlab -nodesktop -nosplash -batch`. It opens no figure window, calls no
% dialog, and never reads subject options, so it is safe in a scripted or CI context and
% cannot modify a dataset.
%
% Only fibre tracts need this route. Atlases are one NIfTI per structure and electrode
% reconstructions are readable with scipy.io, so lnmfig handles both in Python.
%
% Writes into out_dir:
%   fibers_<name>.tsv        streamline points, columns: streamline, x, y, z (mm)
%   lnmfig_export_log.json   what was written, and any structure that was skipped

args = jsondecode(fileread(args_json));
out_dir = args.out_dir;
if ~exist(out_dir, 'dir'); mkdir(out_dir); end
log = struct('what', args.what, 'written', {{}}, 'skipped', {{}}, 'errors', {{}});

try
    switch lower(args.what)
        case 'fibers'
            log = export_fibers(args, out_dir, log);
        otherwise
            log.errors{end+1} = sprintf('Unknown export type "%s". Supported: fibers.', args.what);
    end
catch err
    log.errors{end+1} = sprintf('%s: %s', err.identifier, err.message);
end

fid = fopen(fullfile(out_dir, 'lnmfig_export_log.json'), 'w');
fwrite(fid, jsonencode(log, 'PrettyPrint', true));
fclose(fid);
fprintf('lnmfig_export: %d written, %d skipped, %d errors\n', ...
    numel(log.written), numel(log.skipped), numel(log.errors));
end


function log = export_fibers(args, out_dir, log)
% Read a Lead-DBS fibre file and write its streamlines as a flat TSV.
%
% Lead-DBS stores connectome tracts as a struct with `fibers` (an N x 4 array of point
% coordinates plus a streamline index) and `idx` (points per streamline). Writing the
% points out flat means Python never has to understand the container.

if isempty(args.fibers)
    log.errors{end+1} = 'No fibers path given.';
    return
end
if ~exist(args.fibers, 'file')
    log.errors{end+1} = sprintf('No such fibre file: %s', args.fibers);
    return
end

loaded = load(args.fibers);
if ~isfield(loaded, 'fibers')
    log.skipped{end+1} = sprintf('%s has no "fibers" field (fields: %s)', ...
        args.fibers, strjoin(fieldnames(loaded)', ', '));
    return
end

pts = loaded.fibers;
ids = unique(pts(:, 4));
% Thinning is a display decision, not a data decision: a whole-brain tractogram has more
% streamlines than a printed panel can resolve, and drawing them all makes a grey mass.
if numel(ids) > args.max_streamlines
    keep = round(linspace(1, numel(ids), args.max_streamlines));
    ids = ids(keep);
end
mask = ismember(pts(:, 4), ids);
pts = pts(mask, :);

[~, name, ~] = fileparts(args.fibers);
target = fullfile(out_dir, sprintf('fibers_%s.tsv', name));
fid = fopen(target, 'w');
fprintf(fid, 'streamline\tx\ty\tz\n');
fprintf(fid, '%d\t%.4f\t%.4f\t%.4f\n', [pts(:, 4), pts(:, 1:3)]');
fclose(fid);

log.written{end+1} = target;
end
