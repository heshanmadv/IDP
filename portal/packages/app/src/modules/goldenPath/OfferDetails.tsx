import { CodeSnippet } from '@backstage/core-components';
import Accordion from '@material-ui/core/Accordion';
import AccordionDetails from '@material-ui/core/AccordionDetails';
import AccordionSummary from '@material-ui/core/AccordionSummary';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import MuiLink from '@material-ui/core/Link';
import { makeStyles, Theme } from '@material-ui/core/styles';
import Typography from '@material-ui/core/Typography';
import ExpandMoreIcon from '@material-ui/icons/ExpandMore';
import { ReactNode, useState } from 'react';
import { Offer, PreviewFile } from './types';

const OWNERS: [PreviewFile['owner'], string][] = [
  ['team', 'Yours: the platform never changes them later'],
  ['shared', 'You may edit them: the platform updates them until you do'],
  ['platform', 'Managed by the platform: a change by hand is not deployed'],
];

const LANGUAGES: Record<string, string> = {
  yaml: 'yaml',
  yml: 'yaml',
  java: 'java',
  xml: 'xml',
  md: 'markdown',
  properties: 'properties',
};

const useStyles = makeStyles((theme: Theme) => ({
  facts: {
    display: 'grid',
    gridTemplateColumns: 'max-content 1fr',
    gap: theme.spacing(1, 3),
    margin: theme.spacing(2, 0),
    '& dt': { color: theme.palette.text.secondary },
    '& dd': { margin: 0 },
    [theme.breakpoints.down('xs')]: { gridTemplateColumns: '1fr' },
  },
  list: { margin: 0, paddingLeft: theme.spacing(2.5) },
  files: {
    listStyle: 'none',
    margin: theme.spacing(0.5, 0, 2),
    padding: 0,
    wordBreak: 'break-all',
  },
  file: { fontFamily: 'monospace', fontSize: 13, textAlign: 'left' },
}));

/** "image-scan" -> "image scan" */
const words = (text: string) => text.replace(/-/g, ' ');

const size = (mib: number) =>
  mib < 1024 ? `${mib} MiB` : `${Number((mib / 1024).toFixed(2))} GiB`;

/** Everything a developer should know about a golden path before using it. */
export const OfferDetails = ({ offer }: { offer: Offer }) => {
  const classes = useStyles();
  const [open, setOpen] = useState<PreviewFile>();
  const { fits, options, changes, includes, required, files } = offer;
  const defaults = Object.entries(options).filter(
    ([name]) => !changes.some(change => change.option === name),
  );

  const facts: [string, ReactNode][] = [
    [
      'Why',
      `You asked for ${fits.language} and ${fits.architecture}. It runs on ${
        fits.target === 'vm' ? 'a virtual machine' : 'Kubernetes'
      }.`,
    ],
    [
      'You added',
      changes.map(c => `${c.option}: ${c.to}`).join(', ') ||
        'Nothing, only the defaults',
    ],
    ['Defaults', defaults.map(([k, v]) => `${k}: ${v}`).join(', ')],
    [
      'Includes',
      <ul className={classes.list}>
        {includes.map(({ name, description }) => (
          <li key={name}>{description}</li>
        ))}
      </ul>,
    ],
    [
      'Always on',
      `${required
        .map(words)
        .join(', ')}, and an approval before each deployment`,
    ],
    [
      'Memory',
      `Up to ${size(offer.memory)}${
        fits.target === 'kubernetes' ? " of your team's memory" : ''
      }`,
    ],
  ];

  return (
    <section aria-label={offer.title}>
      <Typography variant="h5">{offer.title}</Typography>
      <Typography color="textSecondary">{offer.description}</Typography>
      <dl className={classes.facts}>
        {facts
          .filter(([, value]) => value)
          .map(([name, value]) => [
            <dt key={name}>{name}</dt>,
            <dd key={`${name}-value`}>{value}</dd>,
          ])}
      </dl>

      <Accordion>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography>{files.length} files will be created</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <div>
            {OWNERS.map(([owner, title]) => (
              <div key={owner}>
                <Typography variant="subtitle2">{title}</Typography>
                <ul className={classes.files}>
                  {files
                    .filter(file => file.owner === owner)
                    .map(file => (
                      <li key={file.path}>
                        <MuiLink
                          component="button"
                          type="button" // not "submit": this is inside a form
                          className={classes.file}
                          onClick={() => setOpen(file)}
                        >
                          {file.path}
                        </MuiLink>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </AccordionDetails>
      </Accordion>

      <Dialog
        open={Boolean(open)}
        onClose={() => setOpen(undefined)}
        maxWidth="md"
        fullWidth
        aria-labelledby="golden-path-file"
      >
        <DialogTitle id="golden-path-file">{open?.path}</DialogTitle>
        <DialogContent dividers>
          {open?.content === undefined ? (
            <Typography>
              Encrypted passwords. New ones are made when the project is
              created.
            </Typography>
          ) : (
            <CodeSnippet
              text={open.content}
              language={LANGUAGES[open.path.split('.').pop()!] ?? 'text'}
              customStyle={{ background: 'transparent', margin: 0 }}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(undefined)}>Close</Button>
        </DialogActions>
      </Dialog>
    </section>
  );
};
